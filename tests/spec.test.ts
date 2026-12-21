import { describe, expect, it } from "vitest";
import { DeploymentSpecSchema } from "../src/domain/spec.js";
import { buildPlan } from "../src/domain/plan.js";

const validSpec = {
  schemaVersion: 1,
  workload: { takServer: true, federationHub: false },
  release: { version: "5.6", packagePath: "/private/tak.zip", packageFamily: "standard-docker" },
  platform: { target: "docker", profile: "production" },
  names: {
    deployment: "tak-test-001",
    server: "tak.example.invalid",
    ca: "TAK-TEST-ROOT",
    takContainer: "tak-test-server",
    databaseContainer: "tak-test-db",
    network: "tak-test-net",
    databaseVolume: "tak-test-pgdata",
  },
  resources: { tak: { cpu: 4, memoryGiB: 8 }, database: { cpu: 2, memoryGiB: 8 }, storageGiB: 40 },
  ports: [
    { role: "clientTls", enabled: true, host: 8089, container: 8089, protocol: "tcp" },
    { role: "federationV2", enabled: true, host: 9001, container: 9001, protocol: "tcp" },
  ],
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
    enabled: true,
    v1Enabled: false,
    v2Enabled: true,
    tokenAuthenticationEnabled: false,
    webBaseUrl: "https://tak.example.invalid:8443/Marti",
  },
} as const;

describe("deployment specification", () => {
  it("accepts a production-sized Docker profile", () => {
    const spec = DeploymentSpecSchema.parse(validSpec);
    expect(buildPlan(spec).warnings).toEqual([
      expect.objectContaining({ code: "TAK_DOCKER_EVALUATION_ONLY" }),
      expect.objectContaining({ code: "FEDERATION_TRUST_REQUIRED" }),
    ]);
  });

  it("rejects duplicate enabled host ports", () => {
    const duplicate = structuredClone(validSpec) as Record<string, unknown>;
    duplicate.ports = [
      { role: "clientTls", enabled: true, host: 8089, container: 8089, protocol: "tcp" },
      { role: "webtak", enabled: true, host: 8089, container: 8443, protocol: "tcp" },
      { role: "federationV2", enabled: true, host: 9001, container: 9001, protocol: "tcp" },
    ];
    expect(() => DeploymentSpecSchema.parse(duplicate)).toThrow(/Duplicate enabled host port/);
  });

  it("requires an administrator certificate user", () => {
    const withoutAdmin = structuredClone(validSpec) as Record<string, unknown>;
    withoutAdmin.users = [{ name: "takuser001", administrator: false }];
    expect(() => DeploymentSpecSchema.parse(withoutAdmin)).toThrow(/administrator/);
  });

  it("keeps per-user certificate password references out of the sanitized plan", () => {
    const spec = DeploymentSpecSchema.parse(validSpec);
    const plan = buildPlan(spec);
    expect(plan.users).toEqual([
      { name: "takadmin001", administrator: true, certificatePassword: "individual-secret" },
    ]);
    expect(JSON.stringify(plan)).not.toContain("prompt://takadmin001-certificate-password");
  });

  it("rejects Federation Hub until its adapter exists", () => {
    const fedhub = structuredClone(validSpec) as Record<string, unknown>;
    fedhub.workload = { takServer: true, federationHub: true };
    expect(() => DeploymentSpecSchema.parse(fedhub)).toThrow(/Federation Hub/);
  });
});
