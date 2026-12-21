import { createWriteStream } from "node:fs";
import { mkdir, mkdtemp, open, rename, rm } from "node:fs/promises";
import type { IncomingMessage } from "node:http";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import { inspectTakPackage } from "./system.js";

// Browsers do not expose the original path. Keep one private copy per digest
// so the existing plan, apply and recovery paths can reopen the same bytes.
export async function receivePackage(request: IncomingMessage, cache: string) {
  const size = Number(request.headers["content-length"]);
  if (!Number.isSafeInteger(size) || size < 4 || size > 8 * 1024 ** 3) {
    throw new Error("Choose a nonempty ZIP up to 8 GB.");
  }
  await mkdir(cache, { recursive: true, mode: 0o700 });
  const dir = await mkdtemp(join(cache, "incoming-"));
  const file = join(dir, "package.zip");
  try {
    await pipeline(request, createWriteStream(file, { flags: "wx", mode: 0o600 }));
    const handle = await open(file, "r");
    try {
      const signature = Buffer.alloc(4);
      await handle.read(signature, 0, 4, 0);
      if (signature.readUInt32LE() !== 0x04034b50) throw new Error("Choose a valid TAK Server Docker ZIP.");
    } finally { await handle.close(); }
    const result = await inspectTakPackage(file);
    if (!result.supported) return { ...result, path: "" };
    const path = join(cache, result.sha256 + ".zip");
    await rename(file, path);
    return { ...result, path };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOSPC") throw new Error("Free up disk space for a local copy of the ZIP and try again.");
    throw error;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
