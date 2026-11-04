import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { browsePackageDirectory } from "../src/installer/package-browser.js";

describe("local package browser", () => {
  it("lists folders and ZIPs, and accepts a pasted quoted ZIP path", async () => {
    const directory = await mkdtemp(join(tmpdir(), "tak-package-browser-"));
    try {
      await mkdir(join(directory, "releases"));
      await writeFile(join(directory, "example.ZIP"), "synthetic listing fixture");
      await writeFile(join(directory, "unrelated.txt"), "not a package");
      const listing = await browsePackageDirectory(`"${join(directory, "example.ZIP")}"`);
      expect(listing.directory).toBe(directory);
      expect(listing.entries).toEqual([
        { name: "releases", path: join(directory, "releases"), directory: true },
        { name: "example.ZIP", path: join(directory, "example.ZIP"), directory: false },
      ]);
      expect((await browsePackageDirectory(join(directory, "releases"))).parentDirectory).toBe(directory);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  it("rejects relative paths without changing the current directory", async () => {
    await expect(browsePackageDirectory("relative/folder")).rejects.toThrow(/absolute/);
  });
});
