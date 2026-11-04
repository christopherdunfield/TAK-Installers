import { z } from "zod";
import { DeploymentSpecSchema, type DeploymentSpec } from "../domain/spec.js";

const PasswordSchema = z
  .string()
  .min(8)
  .max(256)
  .regex(/^[\x20-\x7e]+$/, "Password must contain printable characters and no line breaks");

export const InstallerUserSchema = z.object({
  name: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.-]{2,63}$/),
  administrator: z.boolean(),
  useSharedPassword: z.boolean(),
  password: z.union([PasswordSchema, z.literal("")]).optional(),
});

export const InstallerRequestSchema = z
  .object({
    packagePath: z.string().min(1),
    deploymentName: z.string().regex(/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/),
    serverIdentity: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9.-]{0,252}$/),
    caName: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.-]{1,63}$/),
    resources: z.object({
      takCpu: z.number().positive().max(32),
      takMemoryGiB: z.number().positive().max(128),
      databaseCpu: z.number().positive().max(32),
      databaseMemoryGiB: z.number().positive().max(128),
      storageGiB: z.number().positive().max(4096),
    }),
    ports: z.object({
      clientTls: z.number().int().min(1).max(65535),
      webtak: z.number().int().min(1).max(65535),
      federationHttps: z.number().int().min(1).max(65535),
      certificateEnrollment: z.number().int().min(1).max(65535),
      adminWeb: z.number().int().min(1).max(65535),
    }),
    sharedCertificatePassword: PasswordSchema,
    users: z.array(InstallerUserSchema).min(1).max(100),
  })
  .superRefine((request, context) => {
    const ports = Object.values(request.ports);
    if (new Set(ports).size !== ports.length) {
      context.addIssue({ code: "custom", path: ["ports"], message: "Every enabled host port must be unique" });
    }
    const names = new Set<string>();
    for (const [index, user] of request.users.entries()) {
      const normalized = user.name.toLowerCase();
      if (names.has(normalized)) {
        context.addIssue({ code: "custom", path: ["users", index, "name"], message: "User name is duplicated" });
      }
      names.add(normalized);
      if (!user.useSharedPassword && !user.password) {
        context.addIssue({
          code: "custom",
          path: ["users", index, "password"],
          message: "An individual certificate password is required",
        });
      }
    }
    if (!request.users.some((user) => user.administrator)) {
      context.addIssue({ code: "custom", path: ["users"], message: "At least one user must be an administrator" });
    }
  });

export type InstallerRequest = z.infer<typeof InstallerRequestSchema>;

export function toDeploymentSpec(request: InstallerRequest, detectedVersion: string): DeploymentSpec {
  const name = request.deploymentName;
  return DeploymentSpecSchema.parse({
    schemaVersion: 1,
    workload: { takServer: true, federationHub: false },
    release: {
      version: detectedVersion,
      packagePath: request.packagePath,
      packageFamily: "standard-docker",
    },
    platform: { target: "docker", profile: "evaluation" },
    names: {
      deployment: name,
      server: request.serverIdentity,
      ca: request.caName,
      takContainer: `${name}-server`,
      databaseContainer: `${name}-db`,
      network: `${name}-net`,
      databaseVolume: `${name}-pgdata`,
    },
    resources: {
      tak: { cpu: request.resources.takCpu, memoryGiB: request.resources.takMemoryGiB },
      database: { cpu: request.resources.databaseCpu, memoryGiB: request.resources.databaseMemoryGiB },
      storageGiB: request.resources.storageGiB,
    },
    ports: [
      { role: "clientTls", enabled: true, host: request.ports.clientTls, container: 8089, protocol: "tcp" },
      { role: "webtak", enabled: true, host: request.ports.webtak, container: 8443, protocol: "tcp" },
      {
        role: "federationHttps",
        enabled: true,
        host: request.ports.federationHttps,
        container: 8444,
        protocol: "tcp",
      },
      {
        role: "certificateEnrollment",
        enabled: true,
        host: request.ports.certificateEnrollment,
        container: 8446,
        protocol: "tcp",
      },
      { role: "adminWeb", enabled: true, host: request.ports.adminWeb, container: 8451, protocol: "tcp" },
    ],
    users: request.users.map((user) => ({
      name: user.name,
      administrator: user.administrator,
      ...(user.useSharedPassword
        ? {}
        : { certificatePasswordSecretRef: `session://user-certificate-password/${user.name}` }),
    })),
    certificates: {
      mode: "generate",
      passwordSecretRef: "session://shared-certificate-password",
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

export function sanitizedRequest(request: InstallerRequest) {
  return {
    ...request,
    sharedCertificatePassword: "[secret]",
    users: request.users.map(({ password, ...user }) => ({
      ...user,
      ...(password ? { password: "[secret]" } : {}),
    })),
  };
}
