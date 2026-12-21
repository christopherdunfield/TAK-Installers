import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { spawn } from "node:child_process";
import { JobManager, databaseReady, missingCertificates } from "../src/installer/apply.js";
import { InstallerRequestSchema, sanitizedRequest } from "../src/installer/model.js";

vi.mock("node:child_process", async importOriginal => ({
  ...await importOriginal<typeof import("node:child_process")>(), spawn: vi.fn(),
}));
vi.mock("../src/installer/system.js", () => ({ archiveProgram: "tar", portAvailability: async () => ({ 18089: true }) }));

const request = InstallerRequestSchema.parse({
  packagePath: "synthetic.zip", deploymentName: "tak-recovery-test", serverIdentity: "localhost", caName: "TEST-CA",
  resources: { takCpu: 4, takMemoryGiB: 8, databaseCpu: 2, databaseMemoryGiB: 4, storageGiB: 40 },
  ports: { clientTls: 18089, webtak: 28443, federationHttps: 18444, certificateEnrollment: 18446, adminWeb: 18451 },
  sharedCertificatePassword: "synthetic-shared-password",
  users: [{ name: "testadmin", administrator: true, useSharedPassword: true }],
});
const inspection = {
  path: request.packagePath, fileName: "synthetic.zip", version: "5.7-RELEASE-32", sha256: "0".repeat(64),
  supported: true, rootDirectory: "synthetic-package", entryCount: 1,
};
const temporary: string[] = [];
afterEach(async () => {
  vi.mocked(spawn).mockReset();
  for (const path of temporary.splice(0)) await rm(path, { recursive: true, force: true });
});
async function setup() {
  const root = await mkdtemp(join(tmpdir(), "tak-recovery-test-")); temporary.push(root);
  return { root, manager: new JobManager(root, join(root, "deployments")), deployment: join(root, "deployments", request.deploymentName) };
}

describe("deployment failure and recovery", () => {
  it("retains a redacted build failure and reports it when certificates are missing on retry", async () => {
    const { manager, deployment } = await setup();
    vi.mocked(spawn).mockImplementation(((program: string) => {
      const child = Object.assign(new EventEmitter(), { stdout: new PassThrough(), stderr: new PassThrough() });
      queueMicrotask(async () => {
        if (program === "tar") {
          const tak = join(deployment, "package", inspection.rootDirectory, "tak");
          await mkdir(tak, { recursive: true }); await writeFile(join(tak, "version.txt"), inspection.version);
        }
        if (program === "docker") {
          child.stderr.write("Build failed: synthetic-shared-");
          child.stderr.write("password\n");
        }
        child.emit("close", program === "docker" ? 1 : 0);
      });
      return child;
    }) as unknown as typeof spawn);
    const initial = manager.create(request, inspection);
    await vi.waitFor(async () => expect(JSON.parse(await readFile(join(deployment, "first-failure.json"), "utf8")).phase).toBe("images"));
    expect(initial.state).toBe("failed");
    expect(initial.error).toContain("Build failed: [secret]");
    expect(JSON.stringify(initial)).not.toContain(request.sharedCertificatePassword);
    const first = await readFile(join(deployment, "first-failure.json"), "utf8");
    const retry = manager.resume(request, inspection);
    await vi.waitFor(() => expect(retry.state).toBe("failed"));
    expect(retry.error).toContain("stopped before certificate creation completed");
    expect(retry.error).toContain("Original failure during images");
    expect(retry.error).not.toContain("ENOENT");
    expect(retry.retryCompletionAvailable).toBe(false);
    expect(await readFile(join(deployment, "first-failure.json"), "utf8")).toBe(first);
    expect(manager.diagnostics(retry.id).previousFailure?.phase).toBe("images");
    expect(JSON.stringify(manager.diagnostics(retry.id))).not.toContain(request.sharedCertificatePassword);
    // Retry must not invoke Docker, generate a replacement CA, or delete the deployment.
    expect(vi.mocked(spawn).mock.calls.filter(([program]) => program === "docker")).toHaveLength(1);
    await vi.waitFor(async () => expect(JSON.parse(await readFile(join(deployment, "last-failure.json"), "utf8")).jobId).toBe(retry.id));
  });

  it("explains missing certificates in old deployments without inventing an original failure", async () => {
    const { manager, deployment } = await setup();
    await mkdir(deployment, { recursive: true });
    await writeFile(join(deployment, "installation.json"), JSON.stringify({ request: sanitizedRequest(request) }));
    const retry = manager.resume(request, inspection);
    await vi.waitFor(async () => expect(JSON.parse(await readFile(join(deployment, "last-failure.json"), "utf8")).jobId).toBe(retry.id));
    expect(retry.error).toContain("no saved original failure");
    expect(retry.retryCompletionAvailable).toBe(false);
    await expect(readFile(join(deployment, "first-failure.json"))).rejects.toThrow();
    expect(spawn).not.toHaveBeenCalled();
  });

  it("does not write failure records into a mismatched existing deployment", async () => {
    const { manager, deployment } = await setup();
    await mkdir(deployment, { recursive: true });
    await writeFile(join(deployment, "installation.json"), JSON.stringify({ request: { deploymentName: "someone-else" } }));
    const retry = manager.resume(request, inspection);
    await vi.waitFor(() => expect(retry.state).toBe("failed"));
    expect(retry.error).toContain("does not match");
    await expect(readFile(join(deployment, "last-failure.json"))).rejects.toThrow();
    expect(spawn).not.toHaveBeenCalled();
  });
});

it("recognizes PostGIS load failures even when PostgreSQL restarts", () => {
  const log = 'ERROR: could not load library "/usr/lib/postgresql/15/lib/postgis-3.so": undefined symbol: heap_datum_check';
  expect(() => databaseReady(log + "\nserver started")).toThrow(/binary mismatch/);
  expect(databaseReady("server started")).toBe(false);
  expect(databaseReady("server started\nTAK server database schema is up to date")).toBe(true);
});

it("requires schema confirmation after the hardened PostgreSQL readiness message", () => {
  const ready = "postgres server is ready\n";
  expect(databaseReady(ready)).toBe(false);
  expect(databaseReady("postgres server is not ready\nTAK server database schema is up to date")).toBe(false);
  expect(databaseReady(ready + "TAK server database schema is up to date")).toBe(true);
  expect(() => databaseReady(ready + "SchemaManager - Migration V7__test.sql failed")).toThrow("migration failed");
});

it("rejects a partial CA output directory including an empty administrator certificate", async () => {
  const root = await mkdtemp(join(tmpdir(), "tak-cert-check-"));
  temporary.push(root);
  const dir = join(root, "certs", "files");
  await mkdir(dir, { recursive: true });
  for (const file of ["truststore-root.p12", "truststore-root.jks", "takserver.jks", "ca.pem", "testadmin.p12"]) {
    await writeFile(join(dir, file), "synthetic");
  }
  await writeFile(join(dir, "testadmin.pem"), "");
  expect(await missingCertificates(root, request)).toEqual(["testadmin.pem"]);
  await writeFile(join(dir, "testadmin.pem"), "synthetic");
  expect(await missingCertificates(root, request)).toEqual([]);
});
