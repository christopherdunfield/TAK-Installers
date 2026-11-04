const { spawnSync } = require('node:child_process');

function wslVersionReady(text) {
  const version = text.replace(/\0/g, '').match(/(\d+)\.(\d+)\.(\d+)/);
  if (!version) return false;
  const [, major, minor, patch] = version.map(Number);
  return major > 2 || (major === 2 && (minor > 1 || (minor === 1 && patch >= 5)));
}

function dockerResultReady(result) {
  return result.status === 0 && result.stdout?.trim() === 'linux';
}

function composeVersionReady(text) {
  const version = text.trim().match(/^v?(\d+)\.(\d+)\./);
  return Boolean(version && (Number(version[1]) > 2 || (Number(version[1]) === 2 && Number(version[2]) >= 17)));
}

module.exports = { wslVersionReady, dockerResultReady, composeVersionReady };
if (require.main === module) {
  const [mode, command] = process.argv.slice(2);
  if (!command || !['docker', 'wsl', 'compose'].includes(mode)) process.exit(2);
  const args = mode === 'docker' ? ['info', '--format', '{{.OSType}}'] : mode === 'compose' ? ['compose', 'version', '--short'] : ['--version'];
  const result = spawnSync(command, args, {
    timeout: mode === 'docker' ? 8000 : 15000, windowsHide: true, encoding: 'utf8',
  });
  const ready = mode === 'docker' ? dockerResultReady(result) : result.status === 0 && (mode === 'compose' ? composeVersionReady(result.stdout || '') : wslVersionReady(result.stdout || ''));
  process.exit(ready ? 0 : 1);
}
