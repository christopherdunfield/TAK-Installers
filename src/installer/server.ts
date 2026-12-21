#!/usr/bin/env node
import { randomBytes } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import http, { type IncomingMessage, type ServerResponse } from "node:http";
import { userInfo } from "node:os";
import { basename, join, resolve } from "node:path";
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { z } from "zod";
import { buildPlan } from "../domain/plan.js";
import { JobManager, readArtifact, readBrowserCertificate, type InstallJob } from "./apply.js";
import { InstallerRequestSchema, toDeploymentSpec } from "./model.js";
import { receivePackage } from "./package-upload.js";
import { browsePackageDirectory } from "./package-browser.js";
import {
  inspectTakPackage,
  portAvailability,
  systemReadiness,
} from "./system.js";
import { installerHtml } from "./ui.js";

const repositoryRoot = process.cwd();
const runtimeRoot = process.env.TAK_INSTALLER_DATA_DIR
  ? join(resolve(process.env.TAK_INSTALLER_DATA_DIR), "installer-deployments")
  : join(repositoryRoot, "runtime", "installer-deployments");
const sessionToken = randomBytes(32).toString("base64url");
const jobs = new JobManager(repositoryRoot, runtimeRoot);
const execFileAsync = promisify(execFile);

async function installAdministratorCertificate(job: InstallJob, userName: string) {
  if (process.platform !== "win32") throw new Error("Download the administrator PKCS#12 identity and CA certificate, then import them using your browser certificate settings.");
  const effectiveUser = userInfo().username;
  const desktopUser = process.env.USERNAME;
  if (process.platform === "win32" && desktopUser && effectiveUser.toLowerCase() !== desktopUser.toLowerCase()) {
    throw new Error(
      `Certificate installation is running as ${effectiveUser}, not the desktop user ${desktopUser}. Stop this installer and launch npm run installer from your own PowerShell window.`,
    );
  }
  if (job.state !== "succeeded" || !job.result) throw new Error("The deployment has not completed successfully");
  const credential = job.result.credentials.users.find((user) => user.name === userName && user.administrator);
  if (!credential) throw new Error("The selected identity is not a deployment administrator");
  const installation = JSON.parse(await readFile(join(job.result.deploymentDirectory, "installation.json"), "utf8")) as {
    inspection?: { rootDirectory?: string };
  };
  const packageRoot = installation.inspection?.rootDirectory;
  if (!packageRoot) throw new Error("The package root is missing from the installation record");
  const certificates = join(job.result.deploymentDirectory, "package", packageRoot, "tak", "certs", "files");
  const { stdout } = await execFileAsync(
    "powershell.exe",
    [
      "-NoProfile",
      "-File",
      join(repositoryRoot, "scripts", "install-admin-certificate.ps1"),
      "-CertificatePath",
      join(certificates, `${userName}.p12`),
      "-CaPath",
      join(certificates, "ca.pem"),
    ],
    {
      env: { ...process.env, TAK_INSTALLER_PFX_PASSWORD: credential.certificatePassword },
      maxBuffer: 2 * 1024 * 1024,
      windowsHide: true,
    },
  );
  return JSON.parse(stdout.trim()) as Record<string, unknown>;
}

async function recoverableDeployments() {
  try {
    const entries = await readdir(runtimeRoot, { withFileTypes: true });
    const recoveries: unknown[] = [];
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      try {
        const record = JSON.parse(await readFile(join(runtimeRoot, entry.name, "installation.json"), "utf8")) as {
          request?: { deploymentName?: string };
          inspection?: unknown;
        };
        if (record.request?.deploymentName === entry.name) recoveries.push(record);
      } catch {
        // Ignore folders that are not valid installer deployment records.
      }
    }
    return recoveries;
  } catch {
    return [];
  }
}

function securityHeaders(response: ServerResponse) {
  response.setHeader("cache-control", "no-store");
  response.setHeader("x-content-type-options", "nosniff");
  response.setHeader("x-frame-options", "DENY");
  response.setHeader("referrer-policy", "no-referrer");
  response.setHeader(
    "content-security-policy",
    "default-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'",
  );
}

function json(response: ServerResponse, status: number, value: unknown) {
  securityHeaders(response);
  response.statusCode = status;
  response.setHeader("content-type", "application/json; charset=utf-8");
  response.end(JSON.stringify(value));
}

async function body(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let length = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    length += buffer.length;
    if (length > 2 * 1024 * 1024) throw new Error("Request is too large");
    chunks.push(buffer);
  }
  const text = Buffer.concat(chunks).toString("utf8");
  return text ? JSON.parse(text) : {};
}

function authorized(request: IncomingMessage, url: URL): boolean {
  return request.headers["x-tak-installer-token"] === sessionToken || url.searchParams.get("token") === sessionToken;
}

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url ?? "/", "http://127.0.0.1");
  try {
    if (request.method === "GET" && url.pathname === "/") {
      securityHeaders(response);
      response.setHeader("content-type", "text/html; charset=utf-8");
      response.end(installerHtml(sessionToken));
      return;
    }
    if (!authorized(request, url)) {
      json(response, 403, { error: "This installer session is not authorized" });
      return;
    }
    if (request.method === "GET" && url.pathname === "/api/system") {
      json(response, 200, await systemReadiness());
      return;
    }
    if (request.method === "GET" && url.pathname === "/api/recoveries") {
      json(response, 200, await recoverableDeployments());
      return;
    }
    if (request.method === "POST" && url.pathname === "/api/package/upload") {
      if (request.headers["content-type"] !== "application/zip" || request.headers["x-tak-installer-token"] !== sessionToken) {
        json(response, 403, { error: "Choose the ZIP from the local installer." });
        return;
      }
      json(response, 200, await receivePackage(request, resolve(runtimeRoot, "..", "package-cache")));
      return;
    }
    if (request.method === "POST" && url.pathname === "/api/package/select") {
      json(response, 410, { error: "Refresh the installer to choose a ZIP." });
      return;
    }
    if (request.method === "POST" && url.pathname === "/api/package/browse") {
      const input = z.object({ path: z.string().optional() }).parse(await body(request));
      json(response, 200, await browsePackageDirectory(input.path));
      return;
    }
    if (request.method === "POST" && url.pathname === "/api/package/inspect") {
      const input = z.object({ path: z.string().min(1) }).parse(await body(request));
      json(response, 200, await inspectTakPackage(input.path));
      return;
    }
    if (request.method === "POST" && url.pathname === "/api/ports") {
      const input = z.object({ ports: z.array(z.number().int().min(1).max(65535)).min(1) }).parse(await body(request));
      json(response, 200, await portAvailability(input.ports));
      return;
    }
    if (request.method === "POST" && url.pathname === "/api/plan") {
      const installerRequest = InstallerRequestSchema.parse(await body(request));
      const inspection = await inspectTakPackage(installerRequest.packagePath);
      if (!inspection.supported) throw new Error(inspection.reason);
      const spec = toDeploymentSpec(installerRequest, inspection.version);
      spec.release.sha256 = inspection.sha256;
      json(response, 200, { inspection, plan: buildPlan(spec) });
      return;
    }
    if (request.method === "POST" && url.pathname === "/api/deploy") {
      const installerRequest = InstallerRequestSchema.parse(await body(request));
      const inspection = await inspectTakPackage(installerRequest.packagePath);
      const job = jobs.create(installerRequest, inspection);
      json(response, 202, { jobId: job.id });
      return;
    }
    if (request.method === "POST" && url.pathname === "/api/deploy/resume") {
      const installerRequest = InstallerRequestSchema.parse(await body(request));
      const inspection = await inspectTakPackage(installerRequest.packagePath);
      if (!inspection.supported) throw new Error(inspection.reason);
      const job = jobs.resume(installerRequest, inspection);
      json(response, 202, { jobId: job.id });
      return;
    }
    const diagnosticsMatch = url.pathname.match(/^\/api\/jobs\/([a-f0-9-]+)\/diagnostics$/i);
    if (request.method === "GET" && diagnosticsMatch) {
      response.setHeader("content-disposition", `attachment; filename="TAK-Installer-diagnostics-${diagnosticsMatch[1]}.json"`);
      json(response, 200, jobs.diagnostics(diagnosticsMatch[1]!));
      return;
    }
    const jobMatch = url.pathname.match(/^\/api\/jobs\/([a-f0-9-]+)$/i);
    if (request.method === "GET" && jobMatch) {
      const job = jobs.get(jobMatch[1]!);
      if (!job) {
        json(response, 404, { error: "Installation job not found" });
        return;
      }
      json(response, 200, job);
      return;
    }
    const installCertificateMatch = url.pathname.match(/^\/api\/jobs\/([a-f0-9-]+)\/install-admin-certificate$/i);
    if (request.method === "POST" && installCertificateMatch) {
      const job = jobs.get(installCertificateMatch[1]!);
      if (!job) throw new Error("Installation job not found");
      const input = z.object({ userName: z.string().min(1) }).parse(await body(request));
      json(response, 200, await installAdministratorCertificate(job, input.userName));
      return;
    }
    const browserCertificateMatch = url.pathname.match(/^\/api\/jobs\/([a-f0-9-]+)\/browser-certificates\/([^/]+)$/i);
    if (request.method === "GET" && browserCertificateMatch) {
      const job = jobs.get(browserCertificateMatch[1]!);
      if (!job) throw new Error("Installation job not found");
      const name = decodeURIComponent(browserCertificateMatch[2]!);
      const path = await readBrowserCertificate(job, name);
      securityHeaders(response);
      response.setHeader("content-type", name.endsWith(".p12") ? "application/x-pkcs12" : "application/x-pem-file");
      response.setHeader("content-disposition", `attachment; filename="${name}"`);
      createReadStream(path).pipe(response);
      return;
    }
    const artifactMatch = url.pathname.match(/^\/api\/jobs\/([a-f0-9-]+)\/artifacts\/([^/]+)$/i);
    if (request.method === "GET" && artifactMatch) {
      const job = jobs.get(artifactMatch[1]!);
      if (!job) throw new Error("Installation job not found");
      const artifact = await readArtifact(job, decodeURIComponent(artifactMatch[2]!));
      securityHeaders(response);
      response.statusCode = 200;
      response.setHeader("content-type", "application/zip");
      response.setHeader("content-disposition", `attachment; filename="${basename(artifact.name).replaceAll('"', "")}"`);
      createReadStream(artifact.path).pipe(response);
      return;
    }
    json(response, 404, { error: "Not found" });
  } catch (error) {
    const message =
      error instanceof z.ZodError
        ? error.issues.map((issue) => `${issue.path.join(" → ") || "input"}: ${issue.message}`).join("; ")
        : error instanceof Error
          ? error.message
          : String(error);
    json(response, 400, { error: message });
  }
});

async function listen() {
  let port = 17890;
  while (port < 17920) {
    const available = await new Promise<boolean>((resolvePromise) => {
      const probe = http.createServer();
      probe.once("error", () => resolvePromise(false));
      probe.listen(port, "127.0.0.1", () => probe.close(() => resolvePromise(true)));
    });
    if (available) break;
    port += 1;
  }
  if (port >= 17920) throw new Error("No local installer port is available between 17890 and 17919");
  await new Promise<void>((resolvePromise) => server.listen(port, "127.0.0.1", resolvePromise));
  const installerUrl = `http://127.0.0.1:${port}/`;
  if (process.env.TAK_INSTALLER_READY_FILE) {
    const readyFile = resolve(process.env.TAK_INSTALLER_READY_FILE);
    await mkdir(resolve(readyFile, ".."), { recursive: true });
    await writeFile(readyFile, JSON.stringify({ pid: process.pid, url: installerUrl }), { mode: 0o600 });
  }
  process.stdout.write(`TAK Installer is ready at ${installerUrl}\n`);
  process.stdout.write("Keep this window open while the installer is running. Press Ctrl+C to stop it.\n");
  if (process.env.TAK_INSTALLER_NO_BROWSER !== "1") {
    const opener = spawn(process.platform === "win32" ? "powershell.exe" : "xdg-open",
      process.platform === "win32" ? ["-NoProfile", "-Command", `Start-Process '${installerUrl}'`] : [installerUrl], {
      detached: true,
      stdio: "ignore",
      windowsHide: true,
    });
    opener.on("error", () => process.stdout.write(`Open ${installerUrl} in your browser.\n`));
    opener.unref();
  }
}

process.on("SIGINT", () => server.close(() => process.exit(0)));
process.on("SIGTERM", () => server.close(() => process.exit(0)));

listen().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`TAK Installer failed to start: ${message}`);
  process.exit(1);
});
