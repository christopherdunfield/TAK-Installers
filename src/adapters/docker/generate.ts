import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import YAML from "yaml";
import type { DeploymentSpec } from "../../domain/spec.js";
import type { DeploymentPlan } from "../../domain/plan.js";

function quoteShell(value: string): string {
  return `'${value.replaceAll("'", "'\\''")}'`;
}
export async function generateDockerBundle(spec: DeploymentSpec, plan: DeploymentPlan, outputDirectory: string): Promise<void> {
  const output = resolve(outputDirectory);
  await mkdir(output, { recursive: true });

  const compose = {
    name: spec.names.deployment,
    services: {
      database: {
        build: {
          context: "${TAK_PACKAGE_DIR}",
          dockerfile: "docker/Dockerfile.takserver-db",
        },
        container_name: spec.names.databaseContainer,
        restart: "unless-stopped",
        networks: { tak: { aliases: ["tak-database"] } },
        volumes: ["${TAK_PACKAGE_DIR}/tak:/opt/tak", `${spec.names.databaseVolume}:/var/lib/postgresql/data`],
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
    "",
  ].join("\n");

  const operatorReadme = `# Generated Docker deployment bundle

Deployment: ${spec.names.deployment}
TAK release: ${spec.release.version}
Server identity: ${spec.names.server}

This bundle is generated configuration, not a TAK distribution. Extract the legitimately obtained TAK Docker package outside this repository, copy \`.env.example\` to a private \`.env\`, and set \`TAK_PACKAGE_DIR\` to that absolute directory.

## Review

1. Review \`deployment-plan.json\` and every port mapping.
2. Update the supplied TAK package's CoreConfig and certificate metadata using the generated specification before apply. Automated mutation is a Phase 2 feature.
3. Build with \`docker compose build\`.
4. Start the database and TAK services with \`docker compose up -d\`.
5. Do not treat running containers as success; validate TAK logs and authenticated endpoints.

## Planned certificate users

${spec.users.map((user) => `- ${user.name}${user.administrator ? " (administrator)" : ""}`).join("\n")}

Administrator promotion command shape:

\`java -jar /opt/tak/utils/UserManager.jar certmod -A /opt/tak/certs/files/<certificate-name>\`

## Private output contract

After Phase 2 apply, export the complete \`/opt/tak/certs/files\` directory to \`certs-files.zip\`. Create one enrollment ZIP per user with a preference file, the user's PKCS#12 identity, \`truststore-root.p12\`, and \`MANIFEST/manifest.xml\`. Never commit these artifacts.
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
