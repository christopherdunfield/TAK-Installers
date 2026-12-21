// The original TAK 5.7 bundle uses postgres:15.1 (Debian Bullseye). Its
// bullseye-pgdg repository was archived in 2026 and fresh apt builds now fail.
// Keep PostgreSQL major 15 and Java 17 while using the maintained Bookworm base.
export const TAK57_DATABASE_IMAGE = "postgres:15.19-bookworm@sha256:daeac543477e189e334f159133f4be6dae739b005cec2dfb9d482509fed05465";

export const TAK57_DATABASE_DOCKERFILE = `FROM ${TAK57_DATABASE_IMAGE}
RUN apt-get update \\
    && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends postgresql-15 postgresql-15-postgis-3 openjdk-17-jdk \\
    && rm -rf /var/lib/apt/lists/*
# Verify the actual server and extension together before creating any deployment volume.
USER postgres
RUN initdb -D /tmp/postgis-check --no-sync \\
    && pg_ctl -D /tmp/postgis-check -o "-h '' -k /tmp" -w start \\
    && psql -X -h /tmp -d postgres -v ON_ERROR_STOP=1 -c "CREATE EXTENSION postgis" -c "SELECT version(), postgis_full_version()" \\
    && pg_ctl -D /tmp/postgis-check -m fast -w stop \\
    && rm -rf /tmp/postgis-check
USER root
ENTRYPOINT ["/opt/tak/db-utils/configureInDocker.sh"]
`;

export const majorReview = "TAK 6.x and later require a compatibility review before deployment.";

// Only 5.7 uses the replacement database image. Inspect other packages individually.
export function releaseTrack(version: string): "baseline" | "evaluation" | "review" | "blocked" {
  const match = /^(0|[1-9]\d*)\.(0|[1-9]\d*)(?:\.\d+)?(?:-RELEASE(?:-\d+)?)?$/i.exec(version);
  if (!match) return "blocked";
  const major = Number(match[1]);
  const minor = Number(match[2]);
  if (major > 5) return "review";
  if (major < 5 || minor < 6) return "blocked";
  return minor === 7 ? "baseline" : "evaluation";
}

export interface DatabaseLayout {
  major: number;
  dataDirectory: string;
}

export function inspectDatabase(recipe: string, bootstrap: string): DatabaseLayout {
  const docker = recipe.replace(/^\s*#.*$/gm, "");
  const script = bootstrap.replace(/^\s*#.*$/gm, "");
  const base = /^\s*FROM\s+(?:[\w.:-]+\/)*postgres:(\d+)(?=[.\s@-]|$)/im.exec(docker);
  const resolved = script.replace(/\$(?:PG_MAJOR\b|\{PG_MAJOR\})/g, base?.[1] ?? "");
  const paths = [...new Set(Array.from(resolved.matchAll(/\/var\/lib\/postgresql\/(\d+)\/(?:data|main)\b/g), m => m[0]))];
  const major = Number(base?.[1]);
  const dataDirectory = paths[0];
  if (!base || !Number.isSafeInteger(major) || major < 10 || paths.length !== 1 ||
      !dataDirectory?.startsWith(`/var/lib/postgresql/${major}/`)) {
    throw new Error(`Cannot confirm PostgreSQL storage. Image major: ${base?.[1] ?? "unknown"}. Bootstrap paths: ${paths.join(", ") || "unknown"}. Expected one versioned data directory matching the image.`);
  }
  return { major, dataDirectory };
}

export function checkConnectors(xml: string) {
  const config = xml.replace(/<!--[\s\S]*?-->/g, "");
  const missing = ["stdssl", "https", "fed_https", "cert_https"].filter(
    name => !new RegExp(`\\b_name\\s*=\\s*["']${name}["']`).test(config),
  );
  if (missing.length) throw new Error("CoreConfig.example.xml is missing required connectors: " + missing.join(", "));
}

export const hardenedRecipes = [
  "docker/Dockerfile.hardened-takserver",
  "docker/Dockerfile.hardened-takserver-db",
  "docker/Dockerfile.ca",
] as const;

// Report only the storage declared by the hardened image, never apply
// the standard PostgreSQL entrypoint or mount assumptions to it.
export function inspectHardenedDatabase(recipe: string): DatabaseLayout | undefined {
  const docker = recipe.replace(/^\s*#.*$/gm, "");
  const init = /\/usr\/pgsql-(\d+)\/bin\/initdb\s+-D\s+(\/var\/lib\/postgresql\/data)(?=\s|$)/.exec(docker);
  if (!init || !/^\s*ENV\s+PGDATA=\/var\/lib\/postgresql\/data\s*$/im.test(docker) ||
      !/^\s*VOLUME\s+\/var\/lib\/postgresql\/data\s*$/im.test(docker)) return;
  return { major: Number(init[1]), dataDirectory: init[2]! };
}

// Check the entrypoint contracts independently of container state. Both
// wrapper scripts can sleep indefinitely after a failed child command.
export function checkHardenedStartup(layout: DatabaseLayout | undefined, db: string, server: string, ca: string) {
  const lines = (source: string) => source.split(/\r?\n/).map(line => line.trim()).filter(line => line && !line.startsWith("#"));
  const startup = lines(db);
  const start = layout && startup.indexOf(`/usr/pgsql-${layout.major}/bin/pg_ctl -D ${layout.dataDirectory} -w start`);
  const configure = startup.indexOf("./configure.sh");
  const upgrade = startup.indexOf("java -jar SchemaManager.jar upgrade");
  if (start === undefined || start < 0 || configure <= start || upgrade <= configure) {
    throw new Error("The hardened database startup does not match the image storage and schema setup.");
  }
  const commands = lines(server);
  if (!commands.includes(". ./setenv.sh") || !["config", "messaging", "api"].every(profile =>
    commands.some(line => line.includes("-Dspring.profiles.active=" + profile + " ") && line.includes("takserver.war")))) {
    throw new Error("Unrecognized hardened TAK Server startup profiles.");
  }
  const certificates = lines(ca);
  if (!certificates.includes('CERT_DIR="/tak/certs/files"') || !certificates.includes("./generateClusterCerts.sh")) {
    throw new Error("Unrecognized hardened certificate output directory or generator.");
  }
}
