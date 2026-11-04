import { z } from "zod";

export const PortRoleSchema = z.enum([
  "clientTls",
  "webtak",
  "federationHttps",
  "certificateEnrollment",
  "adminWeb",
  "federationV1",
  "federationV2",
  "federationToken",
  "fedhubAdmin",
  "fedhubBroker",
]);

export const DeploymentSpecSchema = z
  .object({
    schemaVersion: z.literal(1),
    workload: z.object({
      takServer: z.literal(true),
      federationHub: z.boolean().default(false),
    }),
    release: z.object({
      version: z.string().min(1),
      packagePath: z.string().min(1),
      packageFamily: z.enum(["standard-docker", "hardened-docker"]),
      sha256: z.string().regex(/^[a-fA-F0-9]{64}$/).optional(),
    }),
    platform: z.object({
      target: z.literal("docker"),
      profile: z.enum(["evaluation", "production"]),
    }),
    names: z.object({
      deployment: z.string().regex(/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/),
      server: z.string().min(1).max(253),
      ca: z.string().min(1).max(64),
      takContainer: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.-]+$/),
      databaseContainer: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.-]+$/),
      network: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.-]+$/),
      databaseVolume: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.-]+$/),
    }),
    resources: z.object({
      tak: z.object({ cpu: z.number().positive(), memoryGiB: z.number().positive() }),
      database: z.object({ cpu: z.number().positive(), memoryGiB: z.number().positive() }),
      storageGiB: z.number().positive(),
    }),
    ports: z
      .array(
        z.object({
          role: PortRoleSchema,
          enabled: z.boolean(),
          host: z.number().int().min(1).max(65535),
          container: z.number().int().min(1).max(65535),
          protocol: z.enum(["tcp", "udp"]).default("tcp"),
        }),
      )
      .min(1),
    users: z
      .array(
        z.object({
          name: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.-]{2,63}$/),
          administrator: z.boolean(),
          certificatePasswordSecretRef: z.string().min(1).optional(),
        }),
      )
      .min(1),
    certificates: z.object({
      mode: z.literal("generate"),
      passwordSecretRef: z.string().min(1),
      exportFullCertDirectory: z.literal(true),
      createEnrollmentZips: z.literal(true),
    }),
    federation: z.object({
      enabled: z.boolean(),
      v1Enabled: z.boolean(),
      v2Enabled: z.boolean(),
      tokenAuthenticationEnabled: z.boolean(),
      webBaseUrl: z.string().url().optional(),
    }),
  })
  .superRefine((spec, context) => {
    const enabledPorts = spec.ports.filter((port) => port.enabled);
    const seenHostPorts = new Map<string, string>();
    for (const port of enabledPorts) {
      const key = `${port.protocol}:${port.host}`;
      const earlierRole = seenHostPorts.get(key);
      if (earlierRole) {
        context.addIssue({
          code: "custom",
          path: ["ports"],
          message: `Duplicate enabled host port ${key} for ${earlierRole} and ${port.role}`,
        });
      }
      seenHostPorts.set(key, port.role);
    }

    const roles = new Set<string>();
    for (const port of spec.ports) {
      if (roles.has(port.role)) {
        context.addIssue({ code: "custom", path: ["ports"], message: `Port role ${port.role} is duplicated` });
      }
      roles.add(port.role);
    }

    const userNames = new Set<string>();
    for (const user of spec.users) {
      const normalized = user.name.toLowerCase();
      if (userNames.has(normalized)) {
        context.addIssue({ code: "custom", path: ["users"], message: `User ${user.name} is duplicated` });
      }
      userNames.add(normalized);
    }

    if (!spec.users.some((user) => user.administrator)) {
      context.addIssue({ code: "custom", path: ["users"], message: "At least one certificate user must be an administrator" });
    }
    if (spec.federation.v1Enabled && !enabledPorts.some((port) => port.role === "federationV1")) {
      context.addIssue({ code: "custom", path: ["federation", "v1Enabled"], message: "V1 federation requires an enabled federationV1 port" });
    }
    if (spec.federation.v2Enabled && !enabledPorts.some((port) => port.role === "federationV2")) {
      context.addIssue({ code: "custom", path: ["federation", "v2Enabled"], message: "V2 federation requires an enabled federationV2 port" });
    }
    if (spec.workload.federationHub) {
      context.addIssue({ code: "custom", path: ["workload", "federationHub"], message: "Federation Hub is planned but not implemented in the Docker alpha" });
    }
  });

export type DeploymentSpec = z.infer<typeof DeploymentSpecSchema>;
export type PortRole = z.infer<typeof PortRoleSchema>;
