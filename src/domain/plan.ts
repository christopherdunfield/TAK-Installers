import { releaseTrack } from "../adapters/docker/profile.js";
import type { DeploymentSpec } from "./spec.js";

export interface DeploymentWarning {
  code: string;
  message: string;
}
export interface DeploymentPlan {
  schemaVersion: 1;
  target: "docker";
  deployment: string;
  release: { version: string; packageFamily: string; packageFile: string; sha256?: string };
  resources: DeploymentSpec["resources"];
  containers: Array<{ name: string; purpose: string }>;
  ports: Array<{ role: string; mapping: string }>;
  users: Array<{ name: string; administrator: boolean; certificatePassword: "shared-secret" | "individual-secret" }>;
  artifacts: string[];
  warnings: DeploymentWarning[];
}

export function buildPlan(spec: DeploymentSpec): DeploymentPlan {
  const warnings: DeploymentWarning[] = [];
  if (spec.resources.tak.cpu < 4 || spec.resources.tak.memoryGiB < 8 || spec.resources.storageGiB < 40) {
    warnings.push({
      code: "TAK_BELOW_PRODUCTION_BASELINE",
      message: "TAK Server is below the documented 4 CPU, 8 GiB RAM, or 40 GiB storage baseline.",
    });
  }
  if (spec.platform.profile === "production" && warnings.length > 0) {
    warnings.push({
      code: "PRODUCTION_SIZING_ACKNOWLEDGEMENT_REQUIRED",
      message: "A production apply must require explicit acknowledgement of the sizing warning.",
    });
  }
  if (releaseTrack(spec.release.version) === "evaluation") {
    warnings.push({
      code: "TAK_DOCKER_EVALUATION_ONLY",
      message: "Package layout checks do not establish runtime compatibility. Use isolated test data and validate database persistence, TLS, login and enrollment.",
    });
  }
  if (spec.release.packageFamily === "hardened-docker") {
    warnings.push({
      code: "HARDENED_PACKAGE_EXPERIMENTAL",
      message: "Hardened/Iron Bank package automation is not implemented in the Docker alpha.",
    });
  }
  if (spec.federation.enabled) {
    warnings.push({
      code: "FEDERATION_TRUST_REQUIRED",
      message: "Open listeners do not establish federation; CA exchange, truststore changes, outgoing connections, and group mappings remain required.",
    });
  }

  const release: DeploymentPlan["release"] = {
    version: spec.release.version,
    packageFamily: spec.release.packageFamily,
    packageFile: spec.release.packagePath.split(/[\\/]/).at(-1) ?? spec.release.packagePath,
  };
  if (spec.release.sha256) release.sha256 = spec.release.sha256.toLowerCase();

  return {
    schemaVersion: 1,
    target: "docker",
    deployment: spec.names.deployment,
    release,
    resources: spec.resources,
    containers: [
      { name: spec.names.takContainer, purpose: "TAK Server core, API, WebTAK, and configured federation listeners" },
      { name: spec.names.databaseContainer, purpose: "PostgreSQL/PostGIS database supplied by the TAK Docker release" },
    ],
    ports: spec.ports
      .filter((port) => port.enabled)
      .map((port) => ({ role: port.role, mapping: `${port.host}:${port.container}/${port.protocol}` })),
    users: spec.users.map((user) => ({
      name: user.name,
      administrator: user.administrator,
      certificatePassword: user.certificatePasswordSecretRef ? "individual-secret" : "shared-secret",
    })),
    artifacts: [
      "sanitized-deployment-result.json",
      "certs-files.zip (private)",
      ...spec.users.map((user) => `${spec.names.server}-${user.name}-enrollment.zip (private)`),
    ],
    warnings,
  };
}
