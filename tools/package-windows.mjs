import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { createReadStream, createWriteStream } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
// Official Node.js release, verified against nodejs.org/dist/v24.18.0/SHASUMS256.txt.
export const runtime = {
  version: '24.18.0',
  archive: 'node-v24.18.0-win-x64.zip',
  sha256: '0ae68406b42d7725661da979b1403ec9926da205c6770827f33aac9d8f26e821',
};
const tar = process.platform === 'win32' ? join(process.env.SystemRoot, 'System32', 'tar.exe') : 'tar';

async function sha256(path) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex');
}

export function productionPackages(lock) {
  return Object.entries(lock.packages)
    .filter(([name, info]) => name.startsWith('node_modules/') && !info.dev && !info.devOptional)
    .map(([name, info]) => ({ path: name, version: info.version }));
}

export async function stageApplication(source, destination, scripts = ['prepare-core-config.ps1', 'create-local-enrollment-artifacts.ps1', 'install-admin-certificate.ps1']) {
  await mkdir(join(destination, 'dist'), { recursive: true });
  await cp(join(source, 'dist', 'src'), join(destination, 'dist', 'src'), { recursive: true });
  await cp(join(source, 'dist', 'package.json'), join(destination, 'dist', 'package.json'));
  const metadata = JSON.parse(await readFile(join(source, 'package.json'), 'utf8'));
  // Recipients do not need development scripts, npm, or test tooling.
  delete metadata.devDependencies;
  delete metadata.scripts;
  await writeFile(join(destination, 'package.json'), JSON.stringify(metadata, null, 2) + '\n');
  await mkdir(join(destination, 'scripts'));
  for (const script of scripts) {
    await cp(join(source, 'scripts', script), join(destination, 'scripts', script));
  }
  const lock = JSON.parse(await readFile(join(source, 'package-lock.json'), 'utf8'));
  for (const dependency of productionPackages(lock)) {
    if (dependency.path.split('/').includes('..')) throw new Error('Invalid dependency path in lockfile');
    const installed = JSON.parse(await readFile(join(source, dependency.path, 'package.json'), 'utf8'));
    if (installed.version !== dependency.version) throw new Error(`Run npm ci: locked dependency differs from disk: ${dependency.path}`);
    await mkdir(dirname(join(destination, dependency.path)), { recursive: true });
    await cp(join(source, dependency.path), join(destination, dependency.path), { recursive: true });
  }
  return metadata;
}

export async function payloadInventory(directory, relative = '') {
  const files = [];
  for (const entry of await readdir(join(directory, relative), { withFileTypes: true })) {
    const path = relative ? `${relative}/${entry.name}` : entry.name;
    if (entry.isSymbolicLink()) throw new Error(`Refusing a symlink in distribution: ${path}`);
    if (entry.isDirectory()) files.push(...await payloadInventory(directory, path));
    else if (entry.isFile()) files.push({ path, sha256: await sha256(join(directory, path)) });
  }
  return files.sort((a, b) => a.path.localeCompare(b.path));
}

export async function buildWindowsPackage(output = join(root, 'output', 'releases')) {
  const metadata = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
  const name = `TAK-Installer-${metadata.version}-windows-x64`;
  const scratch = await mkdtemp(join(tmpdir(), 'tak-distribution-'));
  await mkdir(output, { recursive: true });
  try {
    const cache = join(root, 'output', 'package-cache');
    await mkdir(cache, { recursive: true });
    const archive = join(cache, runtime.archive);
    let cached = false;
    try { cached = await sha256(archive) === runtime.sha256; } catch { /* Download below. */ }
    if (!cached) {
      console.log(`Downloading official Node.js ${runtime.version} runtime...`);
      const response = await fetch(`https://nodejs.org/dist/v${runtime.version}/${runtime.archive}`, { signal: AbortSignal.timeout(300_000) });
      if (!response.ok || !response.body) throw new Error(`Node download failed: ${response.status}`);
      await pipeline(Readable.fromWeb(response.body), createWriteStream(archive));
    }
    if (await sha256(archive) !== runtime.sha256) throw new Error('Node.js archive checksum mismatch; package not built.');
    const packageRoot = join(scratch, name);
    await mkdir(packageRoot);
    await stageApplication(root, join(packageRoot, 'app'));
    await mkdir(join(packageRoot, 'engine'));
    execFileSync(tar, ['-xf', archive, '-C', scratch, `node-v${runtime.version}-win-x64/node.exe`, `node-v${runtime.version}-win-x64/LICENSE`]);
    await cp(join(scratch, `node-v${runtime.version}-win-x64`, 'node.exe'), join(packageRoot, 'engine', 'node.exe'));
    await cp(join(scratch, `node-v${runtime.version}-win-x64`, 'LICENSE'), join(packageRoot, 'engine', 'NODE-LICENSE.txt'));
    for (const file of ['Inspect TAK ZIP.cmd', 'Start TAK Installer.cmd', 'launcher.ps1', 'install-wsl.ps1', 'prerequisites.cjs', 'START HERE.txt', 'Collect diagnostics.cmd', 'collect-diagnostics.cjs']) {
      await cp(join(root, 'packaging', 'windows', file), join(packageRoot, file));
    }
    await cp(join(root, 'CHANGELOG.md'), join(packageRoot, 'CHANGELOG.md'));
    const files = await payloadInventory(packageRoot);
    await writeFile(join(packageRoot, 'package-manifest.json'), JSON.stringify({ version: metadata.version, nodeVersion: runtime.version, files }, null, 2) + '\n');
    const zip = join(resolve(output), `${name}.zip`);
    execFileSync(tar, ['-a', '-cf', zip, '-C', scratch, name], { timeout: 180_000 });
    const digest = await sha256(zip);
    await writeFile(`${zip}.sha256`, `${digest}  ${name}.zip\n`);
    console.log(JSON.stringify({ zip, sha256: digest, payloadFiles: files.length, nodeVersion: runtime.version }, null, 2));
    return { zip, sha256: digest };
  } finally {
    // mkdtemp creates a fixed, verified child of the OS temporary directory.
    if (dirname(scratch) !== resolve(tmpdir()) || !scratch.split(/[\\/]/).at(-1).startsWith('tak-distribution-')) throw new Error('Unsafe staging cleanup path');
    await rm(scratch, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  buildWindowsPackage().catch(error => { console.error(error.message); process.exitCode = 1; });
}
