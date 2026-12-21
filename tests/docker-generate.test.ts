import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { generateDockerBundle } from "../src/adapters/docker/generate.js";
import { buildPlan } from "../src/domain/plan.js";
import { DeploymentSpecSchema } from "../src/domain/spec.js";
import YAML from "yaml";
import { TAK57_DATABASE_IMAGE } from "../src/adapters/docker/profile.js";

function dockerSpec(version: string) {
  return DeploymentSpecSchema.parse({
    schemaVersion: 1,
    workload: { takServer: true, federationHub: false },
    release: { version, packagePath: "/private/tak.zip", packageFamily: "standard-docker" },
    platform: { target: "docker", profile: "evaluation" },
    names: {
      deployment: "tak-test-001",
      server: "localhost",
      ca: "TAK-TEST-ROOT",
      takContainer: "tak-test-server",
      databaseContainer: "tak-test-db",
      network: "tak-test-net",
      databaseVolume: "tak-test-pgdata",
    },
    resources: { tak: { cpu: 4, memoryGiB: 4 }, database: { cpu: 2, memoryGiB: 4 }, storageGiB: 40 },
    ports: [{ role: "clientTls", enabled: true, host: 8089, container: 8089, protocol: "tcp" }],
    users: [
      {
        name: "takadmin001",
        administrator: true,
        certificatePasswordSecretRef: "prompt://takadmin001-certificate-password",
      },
    ],
    certificates: {
      mode: "generate",
      passwordSecretRef: "prompt://cert-password",
      exportFullCertDirectory: true,
      createEnrollmentZips: true,
    },
    federation: {
      enabled: false,
      v1Enabled: false,
      v2Enabled: false,
      tokenAuthenticationEnabled: false,
    },
  });
}

describe("Docker bundle generation", () => {
  it("uses the validated TAK 5.7 PostgreSQL path and ownership bootstrap", async () => {
    const spec = dockerSpec("5.7-RELEASE-32");
    const output = await mkdtemp(join(tmpdir(), "tak-installer-"));
    try {
      await generateDockerBundle(spec, buildPlan(spec), output);
      const compose = await readFile(join(output, "compose.yaml"), "utf8");
      const envExample = await readFile(join(output, ".env.example"), "utf8");
      expect(compose).toContain("/var/lib/postgresql/15/data");
      expect(compose).toContain("install -d -o postgres -g postgres");
      const generated = YAML.parse(compose);
      expect(generated.services.database.build.dockerfile).toBeUndefined();
      expect(generated.services.database.build.dockerfile_inline).toContain(`FROM ${TAK57_DATABASE_IMAGE}`);
      expect(generated.services.database.build.dockerfile_inline).toContain("postgresql-15 postgresql-15-postgis-3 openjdk-17-jdk");
      expect(generated.services.database.build.dockerfile_inline).toContain('ON_ERROR_STOP=1 -c "CREATE EXTENSION postgis"');
      expect(generated.services.database.build.dockerfile_inline).not.toContain("bullseye");
      expect(envExample).toContain(
        "TAK_USER_CERT_PASSWORD_SECRET_REF_TAKADMIN001=prompt://takadmin001-certificate-password",
      );
    } finally {
      await rm(output, { recursive: true, force: true });
    }
  });

  it.each(["5.6-RELEASE-57", "5.9-RELEASE-1", "5.12", "5.100"])("uses inspected storage and the supplied recipe for %s", async version => {
    const spec = dockerSpec(version);
    const plan = buildPlan(spec);
    expect(plan.warnings.some(w => w.code === "TAK_DOCKER_EVALUATION_ONLY")).toBe(true);
    const output = await mkdtemp(join(tmpdir(), "tak-eval-"));
    try {
      await expect(generateDockerBundle(spec, plan, output)).rejects.toThrow("inspection");
      await generateDockerBundle(spec, plan, output, { major: 16, dataDirectory: "/var/lib/postgresql/16/main" });
      const db = YAML.parse(await readFile(join(output, "compose.yaml"), "utf8")).services.database;
      expect(db.build.dockerfile).toBe("docker/Dockerfile.takserver-db");
      expect(db.build.dockerfile_inline).toBeUndefined();
      expect(db.volumes[1]).toContain("/var/lib/postgresql/16/main");
      expect(db.entrypoint[2]).toContain("/var/lib/postgresql/16/main");
    } finally {
      await rm(output, { recursive: true, force: true });
    }
  });

  it("blocks a new major even with matching storage", async () => {
    const spec = dockerSpec("6.0-RELEASE-1");
    await expect(generateDockerBundle(spec, buildPlan(spec), "unused", {
      major: 16, dataDirectory: "/var/lib/postgresql/16/main",
    })).rejects.toThrow("compatibility review");
  });

  it("rejects releases below 5.6", async () => {
    const spec = dockerSpec("5.5-RELEASE-57");
    await expect(generateDockerBundle(spec, buildPlan(spec), "unused")).rejects.toThrow(
      /does not have a validated Docker compatibility profile/,
    );
  });
});
