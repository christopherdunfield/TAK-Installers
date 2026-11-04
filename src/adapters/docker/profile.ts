// The original TAK 5.7 bundle uses postgres:15.1 (Debian Bullseye). Its
// bullseye-pgdg repository was archived in 2026 and fresh apt builds now fail.
// Keep PostgreSQL major 15 and Java 17 while using the maintained Bookworm base.
export const TAK57_DATABASE_IMAGE = "postgres:15.19-bookworm@sha256:daeac543477e189e334f159133f4be6dae739b005cec2dfb9d482509fed05465";

export const TAK57_DATABASE_DOCKERFILE = `FROM ${TAK57_DATABASE_IMAGE}
RUN apt-get update \\
    && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends postgresql-15-postgis-3 openjdk-17-jdk \\
    && rm -rf /var/lib/apt/lists/*
ENTRYPOINT ["/opt/tak/db-utils/configureInDocker.sh"]
`;
