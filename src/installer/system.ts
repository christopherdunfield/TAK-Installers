import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import net from "node:net";
import { basename } from "node:path";
import { promisify } from "node:util";
import { execFile } from "node:child_process";

const execFileAsync = promisify(execFile);

// Windows ships libarchive tar; Ubuntu's GNU tar cannot inspect ZIP packages.
export const archiveProgram = process.platform === "win32" ? "tar" : "bsdtar";

export interface PackageInspection {
  path: string;
  fileName: string;
  version: string;
  sha256: string;
  supported: boolean;
  reason?: string;
  rootDirectory: string;
  entryCount: number;
}

export async function inspectTakPackage(packagePath: string): Promise<PackageInspection> {
  packagePath = packagePath.trim().replace(/^"(.*)"$/, "$1");
  if (!(await stat(packagePath)).isFile()) throw new Error("Select a TAK Docker ZIP file, not a folder.");
  const { stdout: listing } = await execFileAsync(archiveProgram, ["-tf", packagePath], { timeout: 30_000, windowsHide: true, maxBuffer: 16 * 1024 * 1024 });
  const entries = listing.split(/\r?\n/).filter(Boolean);
  if (entries.length === 0) throw new Error("The selected ZIP is empty");
  for (const entry of entries) {
    const normalized = entry.replaceAll("\\", "/");
    if (normalized.startsWith("/") || normalized.split("/").includes("..")) {
      throw new Error(`Unsafe archive entry detected: ${entry}`);
    }
  }
  const versionEntry = entries.find((entry) => /(^|\/)tak\/version\.txt$/i.test(entry));
  if (!versionEntry) throw new Error("This is not a recognized TAK Server Docker package: tak/version.txt is missing");
  const { stdout: versionText } = await execFileAsync(archiveProgram, ["-xOf", packagePath, versionEntry], {
    timeout: 30_000,
    windowsHide: true,
    maxBuffer: 1024 * 1024,
  });
  const version = versionText.trim();
  const required = [
    /(^|\/)docker\/Dockerfile\.takserver$/i,
    /(^|\/)docker\/Dockerfile\.takserver-db$/i,
    /(^|\/)tak\/CoreConfig\.example\.xml$/i,
    /(^|\/)tak\/certs\/makeRootCa\.sh$/i,
    /(^|\/)tak\/certs\/makeCert\.sh$/i,
  ];
  for (const pattern of required) {
    if (!entries.some((entry) => pattern.test(entry))) {
      throw new Error(`The selected package is missing required content matching ${pattern.source}`);
    }
  }
  const rootDirectory = versionEntry.replace(/\/tak\/version\.txt$/i, "");
  const supported = /^5\.7(?:\.|-|$)/.test(version);
  return {
    path: packagePath,
    fileName: basename(packagePath),
    version,
    sha256: await sha256File(packagePath),
    supported,
    ...(supported ? {} : { reason: `TAK ${version} is detected, but only the validated TAK 5.7 Docker profile can apply.` }),
    rootDirectory,
    entryCount: entries.length,
  };
}

async function sha256File(path: string): Promise<string> {
  const hash = createHash("sha256");
  await new Promise<void>((resolve, reject) => {
    const stream = createReadStream(path, { signal: AbortSignal.timeout(120_000) });
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("end", resolve);
    stream.on("error", reject);
  });
  return hash.digest("hex");
}

export async function systemReadiness() {
  const checks = await Promise.allSettled([
    execFileAsync("docker", ["version", "--format", "{{.Server.Version}}"], { timeout: 10_000, windowsHide: true, maxBuffer: 1024 * 1024 }),
    execFileAsync("docker", ["info", "--format", "{{.NCPU}}|{{.MemTotal}}"], { timeout: 10_000, windowsHide: true, maxBuffer: 1024 * 1024 }),
  ]);
  const version = checks[0].status === "fulfilled" ? checks[0].value.stdout.trim() : null;
  const info = checks[1].status === "fulfilled" ? checks[1].value.stdout.trim().split("|") : [];
  return {
    dockerReady: Boolean(version),
    dockerVersion: version,
    cpu: Number(info[0] ?? 0),
    memoryGiB: Math.round((Number(info[1] ?? 0) / 1024 ** 3) * 10) / 10,
  };
}

export async function isPortAvailable(port: number): Promise<boolean> {
  return await new Promise<boolean>((resolve) => {
    const server = net.createServer();
    server.once("error", () => resolve(false));
    server.once("listening", () => server.close(() => resolve(true)));
    server.listen(port, "127.0.0.1");
  });
}

export async function portAvailability(ports: number[]) {
  return Object.fromEntries(await Promise.all(ports.map(async (port) => [port, await isPortAvailable(port)])));
}
