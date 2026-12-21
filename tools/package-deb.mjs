import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createReadStream, createWriteStream } from 'node:fs';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { stageApplication } from './package-windows.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const runtimes = {
  amd64: {
    version: '24.18.0', nodeArchitecture: 'x64', archive: 'node-v24.18.0-linux-x64.tar.xz',
    sha256: '55aa7153f9d88f28d765fcdad5ae6945b5c0f98a36881703817e4c450fa76742',
  },
  arm64: {
    version: '24.18.0', nodeArchitecture: 'arm64', archive: 'node-v24.18.0-linux-arm64.tar.xz',
    sha256: '58c9520501f6ae2b52d5b210444e24b9d0c029a58c5011b797bc1fe7105886f6',
  },
};
export function targetRuntime(architecture) {
  if (!Object.hasOwn(runtimes, architecture)) throw new Error('Supported Debian architectures: amd64, arm64');
  return runtimes[architecture];
}
export function debianVersion(version) {
  if (!/^\d+\.\d+\.\d+(?:-[a-z0-9.]+)?$/.test(version)) throw new Error('Unsupported package version');
  return version.replace('-', '~') + '-1';
}
async function sha256(path) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex');
}
export function linuxPath(path) {
  return process.platform === 'win32'
    ? execFileSync('wsl.exe', ['-d', process.env.TAK_BUILD_WSL_DISTRO || 'Ubuntu', '--exec', 'wslpath', '-a', path.replaceAll('\\', '/')], { encoding: 'utf8' }).trim()
    : path;
}
export function linuxCommand(program, args, options = {}) {
  return process.platform === 'win32'
    ? execFileSync('wsl.exe', ['-d', process.env.TAK_BUILD_WSL_DISTRO || 'Ubuntu', '--exec', program, ...args], options)
    : execFileSync(program, args, options);
}
export async function buildDeb(output = join(root, 'output', 'releases'), architecture = process.arch === 'arm64' ? 'arm64' : 'amd64') {
  const runtime = targetRuntime(architecture);
  const metadata = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
  const version = debianVersion(metadata.version);
  const name = `tak-installer_${version}_${architecture}.deb`;
  const scratch = await mkdtemp(join(tmpdir(), 'tak-deb-'));
  await mkdir(output, { recursive: true });
  try {
    const cache = join(root, 'output', 'package-cache');
    await mkdir(cache, { recursive: true });
    const archive = join(cache, runtime.archive);
    let valid = false;
    try { valid = await sha256(archive) === runtime.sha256; } catch { /* Download below. */ }
    if (!valid) {
      console.log(`Downloading official Node.js ${runtime.version} Linux runtime...`);
      const response = await fetch(`https://nodejs.org/dist/v${runtime.version}/${runtime.archive}`, { signal: AbortSignal.timeout(300000) });
      if (!response.ok || !response.body) throw new Error(`Node download failed: ${response.status}`);
      await pipeline(Readable.fromWeb(response.body), createWriteStream(archive));
    }
    if (await sha256(archive) !== runtime.sha256) throw new Error('Node.js archive checksum mismatch; package not built.');
    const stage = join(scratch, 'package');
    const lib = join(stage, 'usr', 'lib', 'tak-installer');
    await stageApplication(root, join(lib, 'app'), ['linux-runtime.py']);
    await writeFile(join(lib, 'target.json'), JSON.stringify({ architecture, nodeArchitecture: runtime.nodeArchitecture, version: metadata.version, nodeVersion: runtime.version }, null, 2) + '\n');
    await mkdir(join(lib, 'engine'));
    const tar = process.platform === 'win32' ? join(process.env.SystemRoot, 'System32', 'tar.exe') : 'tar';
    const runtimeDirectory = `node-v${runtime.version}-linux-${runtime.nodeArchitecture}`;
    execFileSync(tar, ['-xf', archive, '-C', scratch, `${runtimeDirectory}/bin/node`, `${runtimeDirectory}/LICENSE`]);
    await cp(join(scratch, runtimeDirectory, 'bin', 'node'), join(lib, 'engine', 'node'));
    await cp(join(root, 'packaging', 'linux', 'launcher.cjs'), join(lib, 'launcher.cjs'));
    await mkdir(join(stage, 'usr', 'bin'), { recursive: true });
    for (const file of ['tak-installer', 'tak-installer-setup']) {
      // Always emit LF even when Git checks shell templates out with CRLF on Windows.
      await writeFile(join(stage, 'usr', 'bin', file), (await readFile(join(root, 'packaging', 'linux', file), 'utf8')).replaceAll('\r\n', '\n'));
    }
    await mkdir(join(stage, 'usr', 'share', 'applications'), { recursive: true });
    await cp(join(root, 'packaging', 'linux', 'tak-installer.desktop'), join(stage, 'usr', 'share', 'applications', 'tak-installer.desktop'));
    const docs = join(stage, 'usr', 'share', 'doc', 'tak-installer');
    await mkdir(docs, { recursive: true });
    for (const [source, target] of [['docs/UBUNTU_PACKAGE.md', 'README.md'], ['docs/ARM64_TESTING.md', 'ARM64_TESTING.md'], ['docs/VALIDATION.md', 'VALIDATION.md'], ['CHANGELOG.md', 'CHANGELOG.md']]) await cp(join(root, source), join(docs, target));
    await cp(join(scratch, runtimeDirectory, 'LICENSE'), join(docs, 'NODE-LICENSE.txt'));
    await writeFile(join(docs, 'copyright'), 'TAK Installer project: https://github.com/christopherdunfield/tak-installer\nApplication licensing: no redistribution license has been declared by the project owner.\nBundled Node.js and dependency license notices are included in this package.\nNode.js: NODE-LICENSE.txt; yaml and zod: /usr/lib/tak-installer/app/node_modules/*/LICENSE.\n');
    await mkdir(join(stage, 'DEBIAN'));
    const control = `Package: tak-installer\nVersion: ${version}\nArchitecture: ${architecture}\nMaintainer: TAK Installer maintainers <christopherdunfield@users.noreply.github.com>\nSection: admin\nPriority: optional\nDepends: libc6 (>= 2.28), libstdc++6, ca-certificates, python3 (>= 3.10), openssl, libarchive-tools, xdg-utils, sudo, docker.io | docker-ce, docker-compose-v2 (>= 2.17) | docker-compose-plugin (>= 2.17), docker-buildx | docker-buildx-plugin\nHomepage: https://github.com/christopherdunfield/tak-installer\nDescription: Local TAK Server deployment wizard for Ubuntu\n Includes a verified private Node.js runtime and application dependencies.\n Uses Docker Engine to deploy an operator-supplied TAK Server Docker package.\n Private deployment data stays in the launching user's XDG data directory.\n`;
    await writeFile(join(stage, 'DEBIAN', 'control'), control);
    const deb = join(resolve(output), name);
    linuxCommand('python3', [linuxPath(join(root, 'tools', 'build-deb.py')), linuxPath(stage), linuxPath(deb)], { stdio: 'inherit', timeout: 300000 });
    const digest = await sha256(deb);
    await writeFile(deb + '.sha256', `${digest}  ${name}\n`);
    console.log(JSON.stringify({ deb, sha256: digest, architecture, nodeVersion: runtime.version }, null, 2));
    return { deb, sha256: digest };
  } finally {
    if (dirname(scratch) !== resolve(tmpdir()) || !scratch.split(/[\\/]/).at(-1).startsWith('tak-deb-')) throw new Error('Unsafe staging cleanup path');
    await rm(scratch, { recursive: true, force: true });
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const { values } = parseArgs({ options: { arch: { type: 'string' } } });
    buildDeb(undefined, values.arch).catch(error => { console.error(error.message); process.exitCode = 1; });
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
