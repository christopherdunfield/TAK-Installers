import { describe, expect, it } from "vitest";
import { InstallerRequestSchema, sanitizedRequest, toDeploymentSpec } from "../src/installer/model.js";

const request = {
  packagePath: "C:/packages/takserver-docker-5.7.zip",
  deploymentName: "tak-local-002",
  serverIdentity: "tak-local-002.local",
  caName: "TAK-LOCAL-002-ROOT",
  resources: {
    takCpu: 4,
    takMemoryGiB: 8,
    databaseCpu: 2,
    databaseMemoryGiB: 4,
    storageGiB: 40,
  },
  ports: {
    clientTls: 18089,
    webtak: 28443,
    federationHttps: 18444,
    certificateEnrollment: 18446,
    adminWeb: 18451,
  },
  sharedCertificatePassword: "shared-example-password",
  users: [
    { name: "takadmin001", administrator: true, useSharedPassword: true, password: "" },
    {
      name: "takuser001",
      administrator: false,
      useSharedPassword: false,
      password: "individual-example-password",
    },
  ],
} as const;

describe("browser installer request", () => {
  it("accepts an empty per-user password when the shared password is selected", () => {
    expect(InstallerRequestSchema.parse(request).users[0]?.password).toBe("");
  });

  it("requires a password for an individual-password user", () => {
    const invalid = {
      ...request,
      users: [request.users[0], { ...request.users[1], password: "" }],
    };
    expect(() => InstallerRequestSchema.parse(invalid)).toThrow(/individual certificate password/i);
  });

  it("removes all password values from the review model", () => {
    const parsed = InstallerRequestSchema.parse(request);
    const review = JSON.stringify(sanitizedRequest(parsed));
    expect(review).not.toContain(request.sharedCertificatePassword);
    expect(review).not.toContain(request.users[1].password);
    expect(review).toContain("[secret]");
  });

  it("maps host ports, users, and secret references into a deployment specification", () => {
    const spec = toDeploymentSpec(InstallerRequestSchema.parse(request), "5.7");
    expect(spec.names.takContainer).toBe("tak-local-002-server");
    expect(spec.ports).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ role: "clientTls", host: 18089, container: 8089 }),
        expect.objectContaining({ role: "adminWeb", host: 18451, container: 8451 }),
      ]),
    );
    expect(spec.users).toEqual([
      { name: "takadmin001", administrator: true },
      {
        name: "takuser001",
        administrator: false,
        certificatePasswordSecretRef: "session://user-certificate-password/takuser001",
      },
    ]);
    expect(spec.certificates.passwordSecretRef).toBe("session://shared-certificate-password");
  });
});
