import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { appendFile, mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { payloadInventory } from './package-windows.mjs';

if (process.platform !== 'win32') throw new Error('This smoke test requires Windows x64.');
if (!process.argv[2]) throw new Error('Usage: node tools/smoke-windows-package.mjs <release.zip>');
const exec = promisify(execFile);
const scratch = await mkdtemp(join(tmpdir(), 'tak-package-smoke-'));
let server;
try {
  const extracted = join(scratch, 'extracted with spaces');
  await mkdir(extracted);
  await exec(join(process.env.SystemRoot, 'System32', 'tar.exe'), ['-xf', resolve(process.argv[2]), '-C', extracted]);
  const [folder] = await readdir(extracted);
  const packageRoot = join(extracted, folder);
  const inventory = await payloadInventory(packageRoot);
  assert.equal(inventory.some(file => /(?:^|\/)(?:runtime|installer-deployments|\.git)(?:\/|$)|\.(?:p12|pfx|jks|pem|key)$/i.test(file.path)), false);
  const manifest = JSON.parse(await readFile(join(packageRoot, 'package-manifest.json'), 'utf8'));
  for (const expected of manifest.files) assert.deepEqual(inventory.find(file => file.path === expected.path), expected);
  const { stdout } = await exec('cmd.exe', ['/d', '/s', '/c', '""Start TAK Installer.cmd" -CheckOnly"'], { cwd: packageRoot, timeout: 60_000, windowsHide: true, windowsVerbatimArguments: true });
  const checks = JSON.parse(stdout.trim().split(/\r?\n/).at(-1));
  assert.equal(checks.PackageValid, true);
  assert.equal(checks.NodeBundled, true);
  const data = join(scratch, 'private data');
  const recovery = { request: { deploymentName: 'smoke-only' }, inspection: { version: 'synthetic' } };
  await mkdir(join(data, 'installer-deployments', 'smoke-only'), { recursive: true });
  await writeFile(join(data, 'installer-deployments', 'smoke-only', 'installation.json'), JSON.stringify(recovery));
  const ready = join(data, 'session.json');
  server = spawn(join(packageRoot, 'engine', 'node.exe'), ['dist/src/installer/server.js'], {
    cwd: join(packageRoot, 'app'), windowsHide: true,
    env: { ...process.env, TAK_INSTALLER_DATA_DIR: data, TAK_INSTALLER_READY_FILE: ready, TAK_INSTALLER_NO_BROWSER: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const url = await new Promise((resolveUrl, reject) => {
    let output = '';
    const timeout = setTimeout(() => reject(new Error('Packaged server did not start')), 15_000);
    server.once('error', error => { clearTimeout(timeout); reject(error); });
    server.once('exit', code => { clearTimeout(timeout); reject(new Error(`Packaged server stopped: ${code}`)); });
    server.stdout.on('data', chunk => {
      output += chunk;
      const match = output.match(/ready at (http:\/\/127\.0\.0\.1:\d+\/)/);
      if (match) { clearTimeout(timeout); resolveUrl(match[1]); }
    });
  });
  const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.ok(html.includes(manifest.version));
  const token = JSON.parse(html.match(/const TOKEN = (.*);/)[1]);
  const recoveries = await fetch(new URL('api/recoveries', url), { headers: { 'x-tak-installer-token': token } });
  assert.deepEqual(await recoveries.json(), [recovery]);
  const system = await fetch(new URL('api/system', url), { headers: { 'x-tak-installer-token': token } });
  assert.equal(system.status, 200);
  const unauthenticated = await fetch(new URL('api/recoveries', url));
  assert.equal(unauthenticated.status, 403);
  assert.equal(JSON.parse(await readFile(ready, 'utf8')).pid, server.pid);
  await appendFile(join(packageRoot, 'app', 'dist', 'src', 'installer', 'server.js'), '\n// synthetic corruption\n');
  let rejected = false;
  try {
    await exec('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', join(packageRoot, 'launcher.ps1'), '-CheckOnly'], { timeout: 60_000, windowsHide: true });
  } catch (error) { rejected = /Package integrity check failed/.test(error.stdout || ''); }
  assert.equal(rejected, true);
  console.log(JSON.stringify({ version: manifest.version, payloadVerified: true, cmdLauncher: 'passed', checkOnly: checks, packagedWizard: 'passed', privateDataIsolation: true, corruptedPayloadRejected: rejected, secretsBundled: false }, null, 2));
} finally {
  if (server && server.exitCode === null) {
    const stopped = new Promise(resolveStopped => server.once('exit', resolveStopped));
    server.kill();
    await stopped;
  }
  if (dirname(scratch) !== resolve(tmpdir()) || !scratch.split(/[\\/]/).at(-1).startsWith('tak-package-smoke-')) throw new Error('Unsafe test cleanup path');
  await rm(scratch, { recursive: true, force: true });
}
