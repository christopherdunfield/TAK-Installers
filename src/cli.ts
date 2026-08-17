#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { generateDockerBundle } from "./adapters/docker/generate.js";
import { buildPlan } from "./domain/plan.js";
import { DeploymentSpecSchema } from "./domain/spec.js";

function usage(): never {
  console.error("Usage: tak-installer <plan|generate> <deployment.json> [--output <directory>]");
  process.exit(2);
}

async function loadSpec(path: string) {
  const raw = await readFile(resolve(path), "utf8");
  return DeploymentSpecSchema.parse(JSON.parse(raw));
}

async function main(): Promise<void> {
  const [command, specPath, ...rest] = process.argv.slice(2);
  if (!command || !specPath) usage();
  const spec = await loadSpec(specPath);
  const plan = buildPlan(spec);

  if (command === "plan") {
    process.stdout.write(`${JSON.stringify(plan, null, 2)}\n`);
    return;
  }

  if (command === "generate") {
    const outputFlag = rest.indexOf("--output");
    const output = outputFlag >= 0 ? rest[outputFlag + 1] : undefined;
    if (!output) usage();
    await generateDockerBundle(spec, plan, output);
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
