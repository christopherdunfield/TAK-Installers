import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import YAML from "yaml";
import type { DeploymentSpec } from "../../domain/spec.js";
import type { DeploymentPlan } from "../../domain/plan.js";
import { majorReview, releaseTrack, type DatabaseLayout, TAK57_DATABASE_DOCKERFILE, TAK57_DATABASE_IMAGE } from "./profile.js";

function quoteShell(value: string): string {
  return `'${value.replaceAll("'", "'\\''")}'`;
}

function secretEnvironmentSuffix(userName: string): string {
  return userName.toUpperCase().replaceAll(/[^A-Z0-9]/g, "_");
}

export async function generateDockerBundle(spec: DeploymentSpec, plan: DeploymentPlan, outputDirectory: string, inspected?: DatabaseLayout): Promise<void> {
  const track = releaseTrack(spec.release.version);
  if (track === "review") throw new Error(majorReview);
  if (track === "blocked" || spec.release.packageFamily !== "standard-docker") {
    throw new Error(`TAK ${spec.release.version} does not have a validated Docker compatibility profile for this package family.`);
  }
  const evaluation = track === "evaluation";
  if (evaluation && (!inspected || !Number.isSafeInteger(inspected.major) || inspected.major < 10 ||
      !["main","data"].some(dir => inspected.dataDirectory === `/var/lib/postgresql/${inspected.major}/${dir}`))) {
    throw new Error("TAK releases outside 5.7 require inspection of a matching Docker ZIP before generation.");
  }
  const data = evaluation ? inspected!.dataDirectory : "/var/lib/postgresql/15/data";
  const databaseDescription = evaluation
    ? `Evaluation only. Uses the supplied database Dockerfile and PostgreSQL ${inspected!.major} storage at ${data}. Validate on an isolated network.`
    : `${TAK57_DATABASE_IMAGE}, PostgreSQL 15, PostGIS 3 and Java 17. Replaces the obsolete 5.7 Bullseye recipe.`;

  const output = resolve(outputDirectory);
  await mkdir(output, { recursive: true });

  const compose = {
    name: spec.names.deployment,
    services: {
      database: {
        build: {
          context: "${TAK_PACKAGE_DIR}",
          ...(evaluation ? { dockerfile: "docker/Dockerfile.takserver-db" } : { dockerfile_inline: TAK57_DATABASE_DOCKERFILE }),
        },
        container_name: spec.names.databaseContainer,
        restart: "unless-stopped",
        entrypoint: [
          "/bin/bash",
          "-lc",
          `install -d -o postgres -g postgres ${data} && exec /opt/tak/db-utils/configureInDocker.sh`,
        ],
        networks: { tak: { aliases: ["tak-database"] } },
        volumes: ["${TAK_PACKAGE_DIR}/tak:/opt/tak", `${spec.names.databaseVolume}:${data}`],
        cpus: String(spec.resources.database.cpu),
        mem_limit: `${spec.resources.database.memoryGiB}g`,
      },
      takserver: {
        build: {
          context: "${TAK_PACKAGE_DIR}",
          dockerfile: "docker/Dockerfile.takserver",
        },
        container_name: spec.names.takContainer,
        restart: "unless-stopped",
        depends_on: ["database"],
        networks: ["tak"],
        volumes: ["${TAK_PACKAGE_DIR}/tak:/opt/tak"],
        ports: spec.ports
          .filter((port) => port.enabled)
          .map((port) => `${port.host}:${port.container}/${port.protocol}`),
        cpus: String(spec.resources.tak.cpu),
        mem_limit: `${spec.resources.tak.memoryGiB}g`,
      },
    },
    networks: { tak: { name: spec.names.network } },
    volumes: { [spec.names.databaseVolume]: { name: spec.names.databaseVolume } },
  };

  const envExample = [
    "# Absolute path to the extracted official TAK Docker release bundle.",
    "TAK_PACKAGE_DIR=/absolute/path/to/takserver-docker-release",
    "",
    "# Secret values are supplied at apply time and must not be committed.",
    `TAK_CERT_PASSWORD_SECRET_REF=${spec.certificates.passwordSecretRef}`,
    ...spec.users
      .filter((user) => user.certificatePasswordSecretRef)
      .map(
        (user) =>
          `TAK_USER_CERT_PASSWORD_SECRET_REF_${secretEnvironmentSuffix(user.name)}=${user.certificatePasswordSecretRef}`,
      ),
    "",
  ].join("\n");

  const operatorReadme = `# Generated Docker deployment bundle

Deployment: ${spec.names.deployment}
TAK release: ${spec.release.version}
Server identity: ${spec.names.server}

Database build profile: ${databaseDescription} Docker Compose 2.17 or later is required.

This bundle is generated configuration, not a TAK distribution. Extract the legitimately obtained TAK Docker package outside this repository, copy \`.env.example\` to a private \`.env\`, and set \`TAK_PACKAGE_DIR\` to that absolute directory.

## Review

1. Review \`deployment-plan.json\` and every port mapping.
2. Configure the supplied TAK package's CoreConfig and certificate metadata before starting these services. This advanced CLI bundle requires manual preparation; use the guided installer for automated configuration and certificate generation.
3. Build with \`docker compose build\`.
4. Start the database and TAK services with \`docker compose up -d\`.
5. Do not treat running containers as success; validate TAK logs and authenticated endpoints.

## Planned certificate users

${spec.users
  .map(
    (user) =>
      `- ${user.name}${user.administrator ? " (administrator)" : ""} — ${user.certificatePasswordSecretRef ? "individual certificate password" : "shared certificate password"}`,
  )
  .join("\n")}

Administrator promotion command shape:

\`java -jar /opt/tak/utils/UserManager.jar certmod -A /opt/tak/certs/files/<certificate-name>\`

## Private output contract

The guided installer creates the complete \`certs-files.zip\` archive and one enrollment ZIP per user. When applying this advanced bundle manually, export the complete \`/opt/tak/certs/files\` directory to \`certs-files.zip\` and create each enrollment ZIP with a preference file, the user's PKCS#12 identity, \`truststore-root.p12\`, and \`MANIFEST/manifest.xml\`. Never commit these artifacts.

The certificate creation stage must resolve each user's individual password secret when present, or the shared certificate password otherwise. The same resolved value protects that user's \`.p12\` and populates only that user's private enrollment preference.
`;

  const shellPreview = [
    "#!/usr/bin/env sh",
    "set -eu",
    "",
    `echo ${quoteShell(`Generated bundle for ${spec.names.deployment}; review deployment-plan.json before applying.`)}`,
    "docker compose config --quiet",
    "docker compose build",
    "docker compose up -d",
    "docker compose ps",
    "",
  ].join("\n");

  await Promise.all([
    writeFile(resolve(output, "compose.yaml"), YAML.stringify(compose), { encoding: "utf8", mode: 0o600 }),
    writeFile(resolve(output, ".env.example"), envExample, { encoding: "utf8", mode: 0o600 }),
    writeFile(resolve(output, "deployment-plan.json"), `${JSON.stringify(plan, null, 2)}\n`, { encoding: "utf8", mode: 0o600 }),
    writeFile(resolve(output, "README.md"), operatorReadme, { encoding: "utf8", mode: 0o600 }),
    writeFile(resolve(output, "apply-preview.sh"), shellPreview, { encoding: "utf8", mode: 0o700 }),
  ]);
}
