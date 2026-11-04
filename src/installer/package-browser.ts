import { readdir, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, resolve } from "node:path";

export async function browsePackageDirectory(input?: string) {
  let directory: string;
  if (input?.trim()) {
    const path = input.trim().replace(/^"(.*)"$/, "$1");
    if (!isAbsolute(path)) throw new Error("Enter an absolute folder or ZIP path.");
    const metadata = await stat(path);
    directory = metadata.isDirectory() ? resolve(path) : dirname(resolve(path));
  } else {
    directory = join(homedir(), "Downloads");
    try { await stat(directory); } catch { directory = homedir(); }
  }
  const entries = (await readdir(directory, { withFileTypes: true }))
    .filter(entry => entry.isDirectory() || (entry.isFile() && /\.zip$/i.test(entry.name)))
    .map(entry => ({ name: entry.name, path: join(directory, entry.name), directory: entry.isDirectory() }))
    .sort((a, b) => Number(b.directory) - Number(a.directory) || a.name.localeCompare(b.name));
  const parent = dirname(directory);
  return { directory, parentDirectory: parent === directory ? null : parent, entries };
}
