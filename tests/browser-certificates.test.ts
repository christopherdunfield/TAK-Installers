import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { readBrowserCertificate, type InstallJob } from "../src/installer/apply.js";

it("allows only public CA and completed administrator identities for browser downloads", async () => {
  const root = await mkdtemp(join(tmpdir(), "tak-browser-cert-test-"));
  try {
    const directory = join(root, "package", "synthetic", "tak", "certs", "files");
    await mkdir(directory, { recursive: true });
    await writeFile(join(root, "installation.json"), JSON.stringify({ inspection: { rootDirectory: "synthetic" } }));
    // File access is tested with non-certificate placeholders, never real keys.
    for (const file of ["ca.pem", "testadmin.p12", "testuser.p12", "ca-private.key"]) await writeFile(join(directory, file), "synthetic placeholder");
    const job: InstallJob = { id: "synthetic", state: "succeeded", createdAt: "synthetic", events: [], result: {
      deploymentDirectory: root, adminUrl: "", webtakUrl: "", clientConnection: "", artifacts: [], credentials: {
        sharedCertificatePassword: "synthetic", users: [
          { name: "testadmin", administrator: true, certificatePassword: "synthetic" },
          { name: "testuser", administrator: false, certificatePassword: "synthetic" },
        ],
      },
    } };
    expect(await readBrowserCertificate(job, "ca.pem")).toBe(join(directory, "ca.pem"));
    expect(await readBrowserCertificate(job, "testadmin.p12")).toBe(join(directory, "testadmin.p12"));
    for (const file of ["testuser.p12", "ca-private.key", "../testadmin.p12"]) await expect(readBrowserCertificate(job, file)).rejects.toThrow(/not found/);
    await expect(readBrowserCertificate({ ...job, state: "running" }, "ca.pem")).rejects.toThrow(/not ready/);
    await writeFile(join(root, "installation.json"), JSON.stringify({ inspection: { rootDirectory: "../outside" } }));
    await expect(readBrowserCertificate(job, "ca.pem")).rejects.toThrow(/Invalid package root/);
  } finally { await rm(root, { recursive: true, force: true }); }
});
