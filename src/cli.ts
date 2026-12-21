#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { generateDockerBundle } from "./adapters/docker/generate.js";
import { inspectTakPackage } from "./installer/system.js";
import { majorReview, releaseTrack } from "./adapters/docker/profile.js";
import { buildPlan } from "./domain/plan.js";
import { DeploymentSpecSchema } from "./domain/spec.js";

function usage(): never {
  console.error("Usage: tak-installer inspect <package.zip>");
  console.error("       tak-installer <plan|generate> <deployment.json> [--output <directory>]");
  process.exit(2);
}

async function loadSpec(path: string) {
  const raw = await readFile(resolve(path), "utf8");
  return DeploymentSpecSchema.parse(JSON.parse(raw));
}

async function main(): Promise<void> {
  const [command, specPath, ...rest] = process.argv.slice(2);
  if (!command || !specPath) usage();
  if (command === "inspect") {
    const { version, packageFamily, sha256, supported, evaluation, database, reason, entryCount } = await inspectTakPackage(specPath);
    const compatibility = !supported ? "Blocked" : evaluation ? "Evaluation only" : "Tested 5.7 profile";
    process.stdout.write(JSON.stringify({ version, packageFamily, compatibility, database, reason, entryCount, sha256 }, null, 2) + "\n");
    if (!supported) process.exitCode = 1;
    return;
  }
  const spec = await loadSpec(specPath);
  let database;
  const track = releaseTrack(spec.release.version);
  if (track === "review") throw new Error(majorReview);
  if (track === "blocked") throw new Error("Select TAK Server 5.x starting at 5.6.");
  if (track === "evaluation") {
    const inspection = await inspectTakPackage(spec.release.packagePath);
    if (!inspection.supported) throw new Error(inspection.reason);
    if (inspection.version !== spec.release.version ||
        (spec.release.sha256 && spec.release.sha256.toLowerCase() !== inspection.sha256)) {
      throw new Error("The inspected package differs from the specified version or SHA-256.");
    }
    spec.release.sha256 = inspection.sha256;
    database = inspection.database;
  }
  const plan = buildPlan(spec);

  if (command === "plan") {
    process.stdout.write(`${JSON.stringify(plan, null, 2)}\n`);
    return;
  }

  if (command === "generate") {
    const outputFlag = rest.indexOf("--output");
    const output = outputFlag >= 0 ? rest[outputFlag + 1] : undefined;
    if (!output) usage();
    await generateDockerBundle(spec, plan, output, database);
    process.stdout.write(`Generated Docker bundle at ${resolve(output)}\n`);
    return;
  }

  usage();
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`TAK Installer failed: ${message}`);
  process.exit(1);
});
