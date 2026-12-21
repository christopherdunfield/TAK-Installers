import { randomBytes, randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { access, stat, mkdir, readFile, writeFile } from "node:fs/promises";
import net from "node:net";
import { basename, join, resolve } from "node:path";
import { promisify } from "node:util";
import { execFile } from "node:child_process";
import { StringDecoder } from "node:string_decoder";
import { buildPlan } from "../domain/plan.js";
import { generateDockerBundle } from "../adapters/docker/generate.js";
import type { InstallerRequest } from "./model.js";
import { sanitizedRequest, toDeploymentSpec } from "./model.js";
import type { PackageInspection } from "./system.js";
import { archiveProgram, portAvailability } from "./system.js";

const execFileAsync = promisify(execFile);

export type JobState = "queued" | "running" | "succeeded" | "failed";
export type EventLevel = "info" | "success" | "warning" | "error";

export interface InstallEvent {
  id: number;
  at: string;
  phase: string;
  level: EventLevel;
  message: string;
}

export interface InstallResult {
  deploymentDirectory: string;
  adminUrl: string;
  webtakUrl: string;
  clientConnection: string;
  artifacts: Array<{ name: string; downloadPath: string }>;
  credentials: {
    sharedCertificatePassword: string;
    users: Array<{ name: string; administrator: boolean; certificatePassword: string }>;
  };
}

export interface InstallJob {
  id: string;
  state: JobState;
  events: InstallEvent[];
  createdAt: string;
  finishedAt?: string;
  error?: string;
  failurePhase?: string;
  retryCompletionAvailable?: boolean;
  previousFailure?: { phase: string; error: string };
  result?: InstallResult;
}

export class JobManager {
  private readonly jobs = new Map<string, InstallJob>();
  private readonly runtimeRoot: string;
  private readonly repositoryRoot: string;

  constructor(repositoryRoot: string, runtimeRoot = join(repositoryRoot, "runtime", "installer-deployments")) {
    this.repositoryRoot = repositoryRoot;
    this.runtimeRoot = runtimeRoot;
  }

  create(request: InstallerRequest, inspection: PackageInspection): InstallJob {
    const job: InstallJob = {
      id: randomUUID(),
      state: "queued",
      events: [],
      createdAt: new Date().toISOString(),
    };
    this.jobs.set(job.id, job);
    void this.apply(job, request, inspection);
    return job;
  }

  resume(request: InstallerRequest, inspection: PackageInspection): InstallJob {
    const job: InstallJob = {
      id: randomUUID(),
      state: "queued",
      events: [],
      createdAt: new Date().toISOString(),
    };
    this.jobs.set(job.id, job);
    void this.resumeExisting(job, request, inspection);
    return job;
  }

  get(id: string): InstallJob | undefined {
    return this.jobs.get(id);
  }

  private event(job: InstallJob, phase: string, message: string, level: EventLevel = "info") {
    job.events.push({ id: job.events.length + 1, at: new Date().toISOString(), phase, level, message });
  }

  private async fail(job: InstallJob, error: unknown, secrets: string[], deploymentRoot?: string, recordFirst = true) {
    job.failurePhase = job.events.at(-1)?.phase ?? "preflight";
    job.error = this.redact(error instanceof Error ? error.message : String(error), secrets);
    job.state = "failed";
    job.finishedAt = new Date().toISOString();
    this.event(job, "failed", job.error, "error");
    if (!deploymentRoot) return;
    const failure = JSON.stringify({ schemaVersion: 1, jobId: job.id, phase: job.failurePhase, error: job.error, at: job.finishedAt }, null, 2);
    try {
      if (recordFirst) {
        try { await writeFile(join(deploymentRoot, "first-failure.json"), failure, { flag: "wx", mode: 0o600 }); }
        catch (writeError) { if ((writeError as NodeJS.ErrnoException).code !== "EEXIST") throw writeError; }
      }
      await writeFile(join(deploymentRoot, "last-failure.json"), failure, { mode: 0o600 });
    } catch {
      this.event(job, "diagnostics", "Could not save failure details; keep this installer session open.", "warning");
    }
  }

  diagnostics(id: string) {
    const job = this.jobs.get(id);
    if (!job) throw new Error("Installation job not found");
    return {
      schemaVersion: 1, jobId: job.id, state: job.state, failurePhase: job.failurePhase,
      error: job.error, previousFailure: job.previousFailure,
      phases: [...new Set(job.events.map(event => event.phase))],
      retryCompletionAvailable: job.retryCompletionAvailable === true,
    };
  }

  private async apply(job: InstallJob, request: InstallerRequest, inspection: PackageInspection) {
    job.state = "running";
    const deploymentRoot = join(this.runtimeRoot, request.deploymentName);
    const packageStage = join(deploymentRoot, "package");
    const bundle = join(deploymentRoot, "bundle");
    let ownsDeployment = false;
    const secretValues = [
      request.sharedCertificatePassword,
      ...request.users.flatMap((user) => (user.password ? [user.password] : [])),
    ];
    const databasePassword = randomBytes(24).toString("base64url");
    secretValues.push(databasePassword);

    try {
      this.event(job, "preflight", "Validating deployment names, ports, package, and Docker availability");
      try {
        await access(deploymentRoot);
        throw new Error(`Deployment directory already exists: ${deploymentRoot}. Choose a new deployment name.`);
      } catch (error) {
        if (error instanceof Error && !error.message.includes("ENOENT")) throw error;
      }
      const availability = await portAvailability(Object.values(request.ports));
      const unavailable = Object.entries(availability)
        .filter(([, available]) => !available)
        .map(([port]) => port);
      if (unavailable.length > 0) {
        throw new Error(`These host ports are already in use: ${unavailable.join(", ")}`);
      }
      if (!inspection.supported) throw new Error(inspection.reason ?? "The selected TAK package is unsupported");

      await mkdir(this.runtimeRoot, { recursive: true, mode: 0o700 });
      await mkdir(deploymentRoot, { mode: 0o700 });
      ownsDeployment = true;
      await mkdir(packageStage);
      this.event(job, "package", `Extracting ${inspection.fileName}`);
      await this.command(job, "package", archiveProgram, ["-xf", request.packagePath, "-C", packageStage], {}, secretValues);
      const extractedRoot = resolve(packageStage, inspection.rootDirectory);
      const takRoot = join(extractedRoot, "tak");
      if ((await readFile(join(takRoot, "version.txt"), "utf8")).trim() !== inspection.version) {
        throw new Error("Extracted release differs from the inspected package");
      }

      const spec = toDeploymentSpec(request, inspection.version);
      spec.release.sha256 = inspection.sha256;
      const plan = buildPlan(spec);
      await mkdir(bundle, { recursive: true });
      await generateDockerBundle(spec, plan, bundle, inspection.database);
      await writeFile(join(bundle, ".env"), `TAK_PACKAGE_DIR=${extractedRoot.replaceAll("\\", "/")}\n`, {
        encoding: "utf8",
        mode: 0o600,
      });
      await writeFile(
        join(deploymentRoot, "installation.json"),
        `${JSON.stringify({ request: sanitizedRequest(request), inspection, plan }, null, 2)}\n`,
        { encoding: "utf8", mode: 0o600 },
      );

      this.event(job, "configuration", `Preparing TAK ${inspection.version} CoreConfig and secure database settings`);
      await this.command(
        job,
        "configuration",
        process.platform === "win32" ? "powershell.exe" : "python3",
        process.platform === "win32" ? [
          "-NoProfile",
          "-File",
          join(this.repositoryRoot, "scripts", "prepare-core-config.ps1"),
          "-TakRoot",
          takRoot,
        ] : [join(this.repositoryRoot, "scripts", "linux-runtime.py"), "configure", takRoot],
        {
          TAK_INSTALLER_DATABASE_PASSWORD: databasePassword,
          TAK_INSTALLER_CERTIFICATE_PASSWORD: request.sharedCertificatePassword,
        },
        secretValues,
      );

      this.event(job, "images", "Building TAK Server and PostgreSQL images. The first build can take several minutes.");
      await this.compose(job, "images", bundle, ["build"], secretValues);

      this.event(job, "database", "Starting PostgreSQL and applying the TAK database schema");
      await this.compose(job, "database", bundle, ["up", "-d", "database"], secretValues);
      await this.waitForDatabase(job, spec.names.databaseContainer, secretValues);

      this.event(job, "takserver", "Starting the TAK Server container");
      await this.compose(job, "takserver", bundle, ["up", "-d", "takserver"], secretValues);
      await this.delay(2_000);

      this.event(job, "certificates", `Creating CA ${request.caName} and server certificate ${request.serverIdentity}`);
      const commonEnvironment = [
        "-e",
        "STATE=NA",
        "-e",
        "CITY=Local",
        "-e",
        "ORGANIZATION=TAK",
        "-e",
        "ORGANIZATIONAL_UNIT=Installer",
      ];
      await this.dockerExec(
        job,
        "certificates",
        spec.names.takContainer,
        commonEnvironment,
        { CAPASS: request.sharedCertificatePassword, PASS: request.sharedCertificatePassword },
        `cd /opt/tak/certs && ./makeRootCa.sh --ca-name ${request.caName}`,
        secretValues,
      );
      await this.dockerExec(
        job,
        "certificates",
        spec.names.takContainer,
        commonEnvironment,
        { CAPASS: request.sharedCertificatePassword, PASS: request.sharedCertificatePassword },
        `cd /opt/tak/certs && ./makeCert.sh server ${request.serverIdentity}`,
        secretValues,
      );

      for (const user of request.users) {
        const userPassword = user.useSharedPassword ? request.sharedCertificatePassword : user.password!;
        this.event(job, "certificates", `Creating certificate for ${user.name}`);
        await this.dockerExec(
          job,
          "certificates",
          spec.names.takContainer,
          commonEnvironment,
          { CAPASS: request.sharedCertificatePassword, PASS: userPassword },
          `cd /opt/tak/certs && ./makeCert.sh client ${user.name}`,
          secretValues,
        );
      }
      await this.command(
        job,
        "certificates",
        "docker",
        [
          "exec",
          spec.names.takContainer,
          "bash",
          "-lc",
          `cp /opt/tak/certs/files/${request.serverIdentity}.jks /opt/tak/certs/files/takserver.jks`,
        ],
        {},
        secretValues,
      );

      if (process.platform === "linux") {
        // Certificates are created by container root on a native Linux bind mount.
        await this.command(job, "certificates", "docker", ["exec", spec.names.takContainer, "chown", "-R",
          `${process.getuid!()}:${process.getgid!()}`, "/opt/tak/certs/files"], {}, secretValues);
      }
      const missing = await missingCertificates(takRoot, request);
      if (missing.length) throw new Error(`Certificate generation left missing or empty files: ${missing.join(", ")}. Completion cannot continue.`);
      job.retryCompletionAvailable = true;

      this.event(job, "takserver", "Restarting TAK Server with the generated identities");
      await this.compose(job, "takserver", bundle, ["restart", "takserver"], secretValues);
      await this.waitForPorts(job, request);
      await this.waitForTakApi(job, spec.names.takContainer, secretValues);
      await this.finalizeDeployment(job, request, deploymentRoot, extractedRoot, spec.names.takContainer, secretValues);
    } catch (error) {
      await this.fail(job, error, secretValues, ownsDeployment ? deploymentRoot : undefined);
    }
  }

  private async resumeExisting(job: InstallJob, request: InstallerRequest, inspection: PackageInspection) {
    job.state = "running";
    const deploymentRoot = join(this.runtimeRoot, request.deploymentName);
    const extractedRoot = resolve(join(deploymentRoot, "package", inspection.rootDirectory));
    const secretValues = [request.sharedCertificatePassword, ...request.users.flatMap((user) => (user.password ? [user.password] : []))];
    let matchingDeployment = false;
    try {
      this.event(job, "recovery", "Validating the existing deployment and certificate identities");
      const installation = JSON.parse(await readFile(join(deploymentRoot, "installation.json"), "utf8")) as {
        inspection?: { sha256?: string };
        request?: { deploymentName?: string; serverIdentity?: string; ports?: unknown; users?: Array<{ name: string; administrator: boolean }> };
      };
      const recorded = installation.request;
      const requestedUsers = request.users.map(({ name, administrator }) => ({ name, administrator }));
      if (
        (installation.inspection?.sha256 && installation.inspection.sha256 !== inspection.sha256) ||
        recorded?.deploymentName !== request.deploymentName ||
        recorded.serverIdentity !== request.serverIdentity ||
        JSON.stringify(recorded.ports) !== JSON.stringify(request.ports) ||
        JSON.stringify(recorded.users?.map(({ name, administrator }) => ({ name, administrator }))) !== JSON.stringify(requestedUsers)
      ) {
        throw new Error("The recovery request does not match the existing deployment record");
      }
      matchingDeployment = true;
      try {
        const first = JSON.parse(await readFile(join(deploymentRoot, "first-failure.json"), "utf8")) as { phase?: string; error?: string };
        if (first.phase && first.error) job.previousFailure = { phase: first.phase, error: this.redact(first.error, secretValues) };
      } catch { /* Older packages did not persist failure details. */ }
      const spec = toDeploymentSpec(request, inspection.version);
      const missing = await missingCertificates(join(extractedRoot, "tak"), request);
      if (missing.length) {
        job.retryCompletionAvailable = false;
        const original = job.previousFailure ? ` Original failure during ${job.previousFailure.phase}: ${job.previousFailure.error}` : " This older deployment has no saved original failure; inspect the earlier deployment error and Docker container status.";
        throw new Error(`The previous deployment stopped before certificate creation completed. Missing: ${missing.join(", ")}. Retry completion requires existing certificates and will not regenerate a CA or overwrite identities.${original}`);
      }
      job.retryCompletionAvailable = true;
      const { stdout } = await execFileAsync("docker", ["inspect", "-f", "{{.State.Running}}", spec.names.takContainer]);
      if (stdout.trim() !== "true") throw new Error("The existing TAK Server container is not running");
      this.event(job, "recovery", "Existing containers and certificates are ready; resuming finalization", "success");
      await this.waitForPorts(job, request);
      await this.waitForTakApi(job, spec.names.takContainer, secretValues);
      await this.finalizeDeployment(job, request, deploymentRoot, extractedRoot, spec.names.takContainer, secretValues);
    } catch (error) {
      await this.fail(job, error, secretValues, matchingDeployment ? deploymentRoot : undefined, false);
    }
  }

  private async finalizeDeployment(
    job: InstallJob,
    request: InstallerRequest,
    deploymentRoot: string,
    extractedRoot: string,
    takContainer: string,
    secretValues: string[],
  ) {
    for (const administrator of request.users.filter((user) => user.administrator)) {
      this.event(job, "administrators", `Granting TAK administrator access to ${administrator.name}`);
      await this.command(
        job,
        "administrators",
        "docker",
        ["exec", takContainer, "bash", "-lc", `cd /opt/tak/utils && java -jar UserManager.jar certmod -A /opt/tak/certs/files/${administrator.name}.pem`],
        {},
        secretValues,
      );
    }

    this.event(job, "artifacts", "Building the complete certificate archive and per-user enrollment packages");
    const artifactEnvironment: Record<string, string> = {
      TAK_INSTALLER_USERS_JSON: JSON.stringify(request.users.map((user) => user.name)),
      TAK_CERT_PASSWORD: request.sharedCertificatePassword,
    };
    for (const user of request.users.filter((candidate) => !candidate.useSharedPassword)) {
      artifactEnvironment[`TAK_USER_CERT_PASSWORD_${user.name.toUpperCase().replaceAll(/[^A-Z0-9]/g, "_")}`] = user.password!;
    }
    await this.command(
      job,
      "artifacts",
      process.platform === "win32" ? "powershell.exe" : "python3",
      process.platform === "win32"
        ? ["-NoProfile", "-File", join(this.repositoryRoot, "scripts", "create-local-enrollment-artifacts.ps1"), "-DeploymentRoot", deploymentRoot, "-TakPackageRoot", extractedRoot, "-ServerHost", request.serverIdentity, "-ClientPort", String(request.ports.clientTls), "-DeploymentName", request.deploymentName]
        : [join(this.repositoryRoot, "scripts", "linux-runtime.py"), "enrollment", deploymentRoot, extractedRoot, request.serverIdentity, String(request.ports.clientTls), request.deploymentName],
      artifactEnvironment,
      secretValues,
    );

    const artifactsDirectory = join(deploymentRoot, "artifacts");
    const artifactNames = ["certs-files.zip", ...request.users.map((user) => `${request.deploymentName}-${user.name}-enrollment.zip`)];
    const existingArtifacts: Array<{ name: string; downloadPath: string }> = [];
    for (const candidate of artifactNames) {
      const path = join(artifactsDirectory, candidate);
      try {
        await access(path);
        existingArtifacts.push({ name: candidate, downloadPath: path });
      } catch {
        // A missing file is excluded from the result and will be visible in artifact diagnostics.
      }
    }
    if (existingArtifacts.length !== artifactNames.length) throw new Error("One or more expected enrollment artifacts were not created");

    job.result = {
      deploymentDirectory: deploymentRoot,
      adminUrl: `https://${request.serverIdentity}:${request.ports.adminWeb}`,
      webtakUrl: `https://${request.serverIdentity}:${request.ports.webtak}`,
      clientConnection: `${request.serverIdentity}:${request.ports.clientTls}:ssl`,
      artifacts: existingArtifacts,
      credentials: {
        sharedCertificatePassword: request.sharedCertificatePassword,
        users: request.users.map((user) => ({
          name: user.name,
          administrator: user.administrator,
          certificatePassword: user.useSharedPassword ? request.sharedCertificatePassword : user.password!,
        })),
      },
    };
    job.state = "succeeded";
    job.finishedAt = new Date().toISOString();
    this.event(job, "complete", "TAK Server is ready and the private enrollment artifacts are available", "success");
  }

  private async compose(job: InstallJob, phase: string, bundle: string, args: string[], secrets: string[]) {
    await this.command(
      job,
      phase,
      "docker",
      ["compose", "--env-file", ".env", "-f", "compose.yaml", ...args],
      {},
      secrets,
      bundle,
    );
  }

  private async dockerExec(
    job: InstallJob,
    phase: string,
    container: string,
    baseEnvironmentArguments: string[],
    secretEnvironment: Record<string, string>,
    script: string,
    secrets: string[],
  ) {
    const environmentArguments = Object.keys(secretEnvironment).flatMap((key) => ["-e", key]);
    await this.command(
      job,
      phase,
      "docker",
      ["exec", ...baseEnvironmentArguments, ...environmentArguments, container, "bash", "-lc", script],
      secretEnvironment,
      secrets,
    );
  }

  private async waitForDatabase(job: InstallJob, container: string, secrets: string[]) {
    const deadline = Date.now() + 5 * 60_000;
    while (Date.now() < deadline) {
      const { stdout, stderr } = await execFileAsync("docker", ["logs", "--tail", "240", container], {
        maxBuffer: 8 * 1024 * 1024,
      });
      const logs = this.redact(`${stdout}\n${stderr}`, secrets);
      if (databaseReady(logs)) {
        this.event(job, "database", "PostgreSQL is ready and the TAK schema is current", "success");
        return;
      }
      if (/database system initialization failed|not a database cluster directory/i.test(logs)) {
        throw new Error("PostgreSQL initialization failed. Review the database container logs.");
      }
      await this.delay(2_000);
    }
    throw new Error("Timed out waiting for the TAK database schema");
  }

  private async waitForPorts(job: InstallJob, request: InstallerRequest) {
    const ports = Object.values(request.ports);
    const deadline = Date.now() + 4 * 60_000;
    while (Date.now() < deadline) {
      const open = await Promise.all(ports.map((port) => this.canConnect(port)));
      if (open.every(Boolean)) {
        this.event(job, "validation", "All configured TAK endpoints are listening", "success");
        return;
      }
      await this.delay(2_000);
    }
    throw new Error("TAK Server started, but one or more configured endpoints did not become ready");
  }

  private async waitForTakApi(job: InstallJob, container: string, secrets: string[]) {
    this.event(job, "api", "Waiting for the TAK API and distributed user-management service");
    const deadline = Date.now() + 6 * 60_000;
    while (Date.now() < deadline) {
      try {
        const { stdout, stderr } = await execFileAsync(
          "docker",
          ["exec", container, "bash", "-lc", "tail -n 240 /opt/tak/logs/takserver-api.log 2>/dev/null"],
          { maxBuffer: 4 * 1024 * 1024 },
        );
        const logs = this.redact(`${stdout}\n${stderr}`, secrets);
        if (/Started TAK Server api Microservice\./i.test(logs)) {
          this.event(job, "api", "TAK API and user-management services are ready", "success");
          return;
        }
        if (/OutOfMemoryError|APPLICATION FAILED TO START/i.test(logs)) {
          throw new Error("The TAK API failed during startup. Review the TAK API log and selected memory allocation.");
        }
      } catch (error) {
        if (error instanceof Error && /failed during startup/i.test(error.message)) throw error;
      }
      await this.delay(2_000);
    }
    throw new Error("Timed out waiting for the TAK API and user-management service");
  }

  private async canConnect(port: number): Promise<boolean> {
    return await new Promise<boolean>((resolve) => {
      const socket = net.createConnection({ host: "127.0.0.1", port });
      socket.setTimeout(750);
      socket.once("connect", () => {
        socket.destroy();
        resolve(true);
      });
      socket.once("timeout", () => {
        socket.destroy();
        resolve(false);
      });
      socket.once("error", () => resolve(false));
    });
  }

  private async command(
    job: InstallJob,
    phase: string,
    program: string,
    args: string[],
    environment: Record<string, string>,
    secrets: string[],
    cwd = this.repositoryRoot,
  ) {
    await new Promise<void>((resolvePromise, rejectPromise) => {
      const child = spawn(program, args, {
        cwd,
        env: { ...process.env, ...environment },
        windowsHide: true,
        shell: false,
      });
      let errorOutput = "";
      const output = { decoder: new StringDecoder("utf8"), pending: "" };
      const errors = { decoder: new StringDecoder("utf8"), pending: "" };
      const emitLine = (line: string, isError: boolean) => {
        const text = this.redact(line, secrets);
        if (isError) errorOutput = `${errorOutput}${text}\n`.slice(-8_000);
        const trimmed = text.trim();
        if (trimmed && !this.noisyLine(trimmed)) this.event(job, phase, trimmed);
      };
      const consume = (chunk: Buffer, isError: boolean) => {
        const stream = isError ? errors : output;
        stream.pending += stream.decoder.write(chunk);
        const lines = stream.pending.split(/\r?\n/);
        stream.pending = lines.pop() ?? "";
        for (const line of lines) emitLine(line, isError);
      };
      child.stdout.on("data", (chunk: Buffer) => consume(chunk, false));
      child.stderr.on("data", (chunk: Buffer) => consume(chunk, true));
      child.once("error", rejectPromise);
      child.once("close", (code) => {
        for (const [stream, isError] of [[output, false], [errors, true]] as const) {
          const last = stream.pending + stream.decoder.end();
          if (last) emitLine(last, isError);
        }
        if (code === 0) resolvePromise();
        else rejectPromise(new Error(`${program} exited with code ${code}: ${errorOutput.trim()}`));
      });
    });
  }

  private noisyLine(line: string) {
    return /^#[0-9]+|^\.{10,}|^\+{10,}|^Get:|^Selecting previously|^Preparing to unpack|^Unpacking |^Setting up /.test(line);
  }

  private redact(value: string, secrets: string[]) {
    return secrets.filter(Boolean).sort((a, b) => b.length - a.length).reduce((text, secret) => text.replaceAll(secret, "[secret]"), value);
  }

  private async delay(milliseconds: number) {
    await new Promise((resolvePromise) => setTimeout(resolvePromise, milliseconds));
  }
}

export async function readArtifact(job: InstallJob, artifactName: string): Promise<{ path: string; name: string }> {
  if (job.state !== "succeeded" || !job.result) throw new Error("Artifacts are not ready");
  const artifact = job.result.artifacts.find((candidate) => candidate.name === basename(artifactName));
  if (!artifact) throw new Error("Artifact not found");
  await access(artifact.downloadPath);
  return { path: artifact.downloadPath, name: artifact.name };
}

export async function readBrowserCertificate(job: InstallJob, fileName: string): Promise<string> {
  if (job.state !== "succeeded" || !job.result) throw new Error("Certificates are not ready");
  const allowed = ["ca.pem", ...job.result.credentials.users.filter(user => user.administrator).map(user => `${user.name}.p12`)];
  if (!allowed.includes(fileName)) throw new Error("Browser certificate not found");
  const record = JSON.parse(await readFile(join(job.result.deploymentDirectory, "installation.json"), "utf8")) as { inspection?: { rootDirectory?: string } };
  const packageRoot = record.inspection?.rootDirectory;
  if (!packageRoot || packageRoot.replaceAll("\\", "/").split("/").includes("..") || /^[/\\]|^[a-z]:/i.test(packageRoot)) throw new Error("Invalid package root in installation record");
  const path = join(job.result.deploymentDirectory, "package", packageRoot, "tak", "certs", "files", fileName);
  await access(path);
  return path;
}

export function databaseReady(logs: string): boolean {
  const current = /TAK server database schema is up to date/i;
  const started = /\b(?:server started|postgres server is ready)\b/i;
  if (current.test(logs) && started.test(logs)) return true;
  if (/postgis[^\r\n]*\.so[^\r\n]*undefined symbol/i.test(logs)) {
    throw new Error("TAK schema setup failed. PostgreSQL could not load PostGIS due to a binary mismatch. Rebuild the database image with compatible packages.");
  }
  if (/SchemaManager[^\r\n]*Migration [^\r\n]+ failed/i.test(logs)) {
    throw new Error("TAK database migration failed. Check the database container logs for the SQL error.");
  }
  return false;
}

export async function missingCertificates(takRoot: string, request: InstallerRequest): Promise<string[]> {
  const required = ["truststore-root.p12", "truststore-root.jks", "takserver.jks", "ca.pem",
    ...request.users.map(user => user.name + ".p12"),
    ...request.users.filter(user => user.administrator).map(user => user.name + ".pem")];
  const missing: string[] = [];
  for (const file of required) {
    const entry = await stat(join(takRoot, "certs", "files", file)).catch(() => undefined);
    if (!entry?.isFile() || !entry.size) missing.push(file);
  }
  return missing;
}
