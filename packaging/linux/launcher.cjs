const { spawn, spawnSync } = require('node:child_process');
const { mkdirSync, readFileSync } = require('node:fs');
const { homedir } = require('node:os');
const { isAbsolute, join } = require('node:path');

function dataDirectory(environment = process.env, home = homedir()) {
  const base = environment.XDG_DATA_HOME || join(home, '.local', 'share');
  if (!isAbsolute(base)) throw new Error('XDG_DATA_HOME must be an absolute path.');
  return join(base, 'tak-installer');
}
function composeReady(version) {
  const match = String(version).trim().match(/^v?(\d+)\.(\d+)\.(\d+)/);
  return Boolean(match && (+match[1] > 2 || (+match[1] === 2 && +match[2] >= 17)));
}
function validateArchitecture(platform, architecture, target) {
  const supported = { amd64: 'x64', arm64: 'arm64' };
  if (!Object.hasOwn(supported, target.architecture) || target.nodeArchitecture !== supported[target.architecture]) {
    throw new Error('Invalid package architecture metadata. Reinstall the correct package.');
  }
  if (platform !== 'linux' || architecture !== target.nodeArchitecture) {
    throw new Error(`This package requires Ubuntu ${target.architecture}. Install the package that matches your operating system architecture.`);
  }
}
function prerequisites(run = (program, args) => spawnSync(program, args, { encoding: 'utf8', timeout: 15000 })) {
  for (const [program, args] of [['python3', ['--version']], ['openssl', ['version']], ['bsdtar', ['--version']]]) {
    if (run(program, args).status !== 0) throw new Error(`Missing ${program}. Reinstall the package with sudo apt install ./tak-installer_*.deb.`);
  }
  const engine = run('docker', ['info', '--format', '{{.OSType}}']);
  if (engine.status !== 0 || engine.stdout.trim() !== 'linux') {
    throw new Error('Docker Linux engine is unavailable. On a new Ubuntu install, run tak-installer-setup, then log out and log back in. For an existing Docker installation, check your Docker context and engine.');
  }
  const compose = run('docker', ['compose', 'version', '--short']);
  if (compose.status !== 0 || !composeReady(compose.stdout)) throw new Error('Docker Compose 2.17 or later is required. Install docker-compose-v2 or docker-compose-plugin.');
}
function main() {
  validateArchitecture(process.platform, process.arch, JSON.parse(readFileSync(join(__dirname, 'target.json'), 'utf8')));
  if (process.getuid() === 0) throw new Error('Launch tak-installer as your normal user, without sudo. Use tak-installer-setup for Docker access.');
  const os = readFileSync('/etc/os-release', 'utf8');
  if (!/^ID=ubuntu$/m.test(os) || !/^VERSION_ID="?(22\.04|24\.04|26\.04)"?$/m.test(os)) throw new Error('Supported: Ubuntu 22.04, 24.04, or 26.04 LTS.');
  const args = process.argv.slice(2);
  if (args.some(arg => !['--check-only', '--no-browser'].includes(arg))) throw new Error('Usage: tak-installer [--check-only] [--no-browser]');
  prerequisites();
  if (args.includes('--check-only')) { console.log('Ubuntu dependencies and Docker are ready.'); return; }
  process.umask(0o077);
  const directory = dataDirectory();
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const child = spawn(process.execPath, [join(__dirname, 'app', 'dist', 'src', 'installer', 'server.js')], {
    cwd: join(__dirname, 'app'), stdio: 'inherit',
    env: { ...process.env, TAK_INSTALLER_DATA_DIR: directory,
      ...(args.includes('--no-browser') ? { TAK_INSTALLER_NO_BROWSER: '1' } : {}) },
  });
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
  child.once('error', error => { console.error(error.message); process.exitCode = 1; });
  child.once('exit', code => { process.exitCode = code ?? 1; });
}
module.exports = { composeReady, dataDirectory, prerequisites, validateArchitecture };
if (require.main === module) {
  try { main(); } catch (error) { console.error(error.message); process.exitCode = 1; }
}
