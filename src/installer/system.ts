import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import net from "node:net";
import { basename } from "node:path";
import { promisify } from "node:util";
import { execFile } from "node:child_process";

import { checkHardenedStartup, hardenedRecipes, inspectHardenedDatabase, checkConnectors, inspectDatabase, majorReview, releaseTrack, type DatabaseLayout } from "../adapters/docker/profile.js";

const execFileAsync = promisify(execFile);

// Windows ships libarchive tar; Ubuntu's GNU tar cannot inspect ZIP packages.
export const archiveProgram = process.platform === "win32" ? "tar" : "bsdtar";

export interface PackageInspection {
  packageFamily?: "standard-docker" | "hardened-docker";
  path: string;
  fileName: string;
  version: string;
  sha256: string;
  supported: boolean;
  reason?: string;
  database?: DatabaseLayout;
  evaluation?: boolean;
  rootDirectory: string;
  entryCount: number;
}

export async function inspectTakPackage(packagePath: string): Promise<PackageInspection> {
  packagePath = packagePath.trim().replace(/^"(.*)"$/, "$1");
  if (!(await stat(packagePath)).isFile()) throw new Error("Select a TAK Docker ZIP file, not a folder.");
  const { stdout: listing } = await execFileAsync(archiveProgram, ["-tf", packagePath], { timeout: 30_000, windowsHide: true, maxBuffer: 16 * 1024 * 1024 });
  const entries = listing.split(/\r?\n/).filter(Boolean);
  if (entries.length === 0) throw new Error("The selected ZIP is empty");
  const files = new Map<string, string>();
  for (const entry of entries) {
    const name = entry.replace(/^\.\//, "");
    if (/^(?:\/|[a-z]:|-)/i.test(name) || name.includes("\\") || name.split("/").includes("..")) {
      throw new Error(`Unsafe archive entry detected: ${entry}`);
    }
    if (!name || name.endsWith("/")) continue;
    if (files.has(name)) throw new Error(`Duplicate package entry: ${name}`);
    files.set(name, entry);
  }
  const versions = [...files.keys()].filter(name => /(^|\/)tak\/version\.txt$/.test(name));
  if (versions.length !== 1) throw new Error("Expected exactly one tak/version.txt in a TAK Docker package");
  const prefix = versions[0]!.slice(0, -"tak/version.txt".length);
  const rootDirectory = prefix.slice(0, -1) || ".";
  const required = (relative: string) => {
    const entry = files.get(prefix + relative);
    if (!entry) throw new Error("The selected package is missing " + relative + " under its release directory");
    return entry;
  };
  async function read(relative: string) {
    const { stdout } = await execFileAsync(archiveProgram, ["-xOf", packagePath, required(relative)], {
      timeout: 30_000, windowsHide: true, maxBuffer: 2 * 1024 * 1024,
    });
    return stdout.trim();
  }
  const version = await read("tak/version.txt");
  const track = releaseTrack(version);
  const hardened = hardenedRecipes.slice(0, 2).some(name => files.has(prefix + name));
  let reason: string | undefined;
  let database: DatabaseLayout | undefined;
  try {
    if (hardened) {
      for (const name of hardenedRecipes) required(name);
      database = inspectHardenedDatabase(await read(hardenedRecipes[1]));
      for (const name of ["tak/db-utils/configure.sh", "tak/db-utils/pg_hba.conf", "tak/db-utils/SchemaManager.jar",
        "tak/setenv.sh", "tak/certs/generateClusterCerts.sh"]) required(name);
      const [db, server, ca] = await Promise.all([
        read("tak/db-utils/configureInDocker.sh"), read("tak/configureInDocker.sh"),
        read("tak/certs/generateClusterCertsIfNoneExist.sh"),
      ]);
      checkHardenedStartup(database, db, server, ca);
      reason = "Hardened Docker detected. This installer can inspect it, but deployment requires a separate database and certificate setup. Choose the standard TAK Server Docker ZIP to deploy.";
    } else {
      for (const name of ["docker/Dockerfile.takserver", "docker/Dockerfile.takserver-db",
        "tak/CoreConfig.example.xml", "tak/certs/makeRootCa.sh", "tak/certs/makeCert.sh"]) required(name);
      if (track === "blocked") reason = "Select a standard TAK Server Docker release, version 5.6 or later within 5.x.";
      if (track === "evaluation" || track === "review") {
        required("tak/utils/UserManager.jar");
        const [recipe, bootstrap, xml] = await Promise.all([
          read("docker/Dockerfile.takserver-db"), read("tak/db-utils/configureInDocker.sh"), read("tak/CoreConfig.example.xml"),
        ]);
        checkConnectors(xml);
        database = inspectDatabase(recipe, bootstrap);
      }
    }
  } catch (error) {
    reason = error instanceof Error ? error.message : "Package compatibility check failed";
  }
  if (track === "review") reason = reason ? majorReview + " " + reason : majorReview;
  return {
    packageFamily: hardened ? "hardened-docker" : "standard-docker",
    path: packagePath,
    fileName: basename(packagePath),
    version,
    sha256: await sha256File(packagePath),
    supported: !reason,
    evaluation: !hardened && track === "evaluation",
    ...(database ? { database } : {}),
    ...(reason ? { reason } : {}),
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
