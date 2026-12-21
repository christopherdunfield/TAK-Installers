import { describe, expect, it } from "vitest";
import { checkHardenedStartup, inspectHardenedDatabase, checkConnectors, inspectDatabase, releaseTrack } from "../src/adapters/docker/profile.js";

describe("standard Docker compatibility", () => {
  it.each(["5.7", "5.7.0-RELEASE-60", "5.7-RELEASE-32"])("retains baseline %s", version => {
    expect(releaseTrack(version)).toBe("baseline");
  });
  it.each(["5.6", "5.6-RELEASE-57", "5.12", "5.123.4-RELEASE-2", "5.8-RELEASE-1", "5.9.0-RELEASE-10", "5.10"])("evaluates %s", version => {
    expect(releaseTrack(version)).toBe("evaluation");
  });
  it.each(["6.0", "6.7", "6.12.0-RELEASE-2", "7.0"])("requires review of %s", version => {
    expect(releaseTrack(version)).toBe("review");
  });
  it.each(["4.99", "5.5.99-RELEASE-1", "5.9-RC-1", "5.7junk", "5.7.0-RELEASE-1/"])("blocks %s", version => {
    expect(releaseTrack(version)).toBe("blocked");
  });
  it("matches the database path and image major", () => {
    const recipe = "FROM postgres:16.6-bookworm";
    expect(inspectDatabase(recipe, "export PGDATA=/var/lib/postgresql/$PG_MAJOR/data")).toEqual({
      major: 16, dataDirectory: "/var/lib/postgresql/16/data",
    });
    expect(() => inspectDatabase(recipe, "/var/lib/postgresql/15/data")).toThrow("storage");
    expect(() => inspectDatabase(recipe, "# /var/lib/postgresql/16/data")).toThrow("storage");
    expect(() => inspectDatabase(recipe, "/var/lib/postgresql/16/data /var/lib/postgresql/16/main")).toThrow("storage");
  });
  it("rejects commented out connectors", () => {
    const xml = '<input _name="stdssl"/><connector _name="https"/><connector _name="cert_https"/>';
    expect(() => checkConnectors(xml + '<!-- <connector _name="fed_https"/> -->')).toThrow("fed_https");
    expect(() => checkConnectors(xml + '<connector _name="fed_https"/>')).not.toThrow();
  });
});

it("reports hardened storage only when the volume, environment and initdb agree", () => {
  const recipe = [
    "VOLUME /var/lib/postgresql/data",
    "ENV PGDATA=/var/lib/postgresql/data",
    "RUN /usr/pgsql-18/bin/initdb -D /var/lib/postgresql/data --no-locale -E UTF8",
  ].join("\n");
  expect(inspectHardenedDatabase(recipe)).toEqual({ major: 18, dataDirectory: "/var/lib/postgresql/data" });
  expect(inspectHardenedDatabase(recipe.replace("PGDATA=", "OTHER="))).toBeUndefined();
});

it("checks hardened startup paths, schema order, profiles and certificate output", () => {
  const layout = { major: 18, dataDirectory: "/var/lib/postgresql/data" };
  const db = ["/usr/pgsql-18/bin/pg_ctl -D /var/lib/postgresql/data -w start", "./configure.sh", "java -jar SchemaManager.jar upgrade"].join("\r\n");
  const server = [". ./setenv.sh", ...["api","config","messaging"].map(p => "java -Dspring.profiles.active=" + p + " takserver.war &")].join("\n");
  const ca = 'CERT_DIR="/tak/certs/files"\n  ./generateClusterCerts.sh';
  expect(() => checkHardenedStartup(layout, db, server, ca)).not.toThrow();
  expect(() => checkHardenedStartup(layout, db.replace("18", "17"), server, ca)).toThrow("database");
  expect(() => checkHardenedStartup(layout, db.replace("./configure.sh", "# ./configure.sh"), server, ca)).toThrow("database");
  expect(() => checkHardenedStartup(layout, db, server.replace("api", "other"), ca)).toThrow("profiles");
  expect(() => checkHardenedStartup(layout, db, server, ca.replace("files", "other"))).toThrow("certificate");
});
