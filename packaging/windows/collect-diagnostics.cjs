const { spawnSync } = require('node:child_process');
const { existsSync } = require('node:fs');
const { mkdir, readFile, readdir, writeFile } = require('node:fs/promises');
const { totalmem, release } = require('node:os');
const { join, resolve, sep } = require('node:path');

function findDocker() {
  const roots = [process.env.ProgramFiles && join(process.env.ProgramFiles, 'Docker', 'Docker'), process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Programs', 'DockerDesktop'), process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Programs', 'Docker', 'Docker')].filter(Boolean);
  return roots.map(root => join(root, 'resources', 'bin', 'docker.exe')).find(existsSync);
}

async function collectDiagnostics(options = {}) {
  const dataRoot = options.dataRoot || join(process.env.LOCALAPPDATA, 'TAKInstaller');
  const docker = options.docker || findDocker();
  const run = options.run || ((args) => docker ? spawnSync(docker, args, { encoding: 'utf8', timeout: 10_000, windowsHide: true }) : { status: 1 });
  const engine = run(['info', '--format', '{{.ServerVersion}}|{{.OSType}}|{{.NCPU}}|{{.MemTotal}}']);
  const fields = engine.status === 0 ? engine.stdout.trim().split('|') : [];
  const report = {
    schemaVersion: 1, createdAt: new Date().toISOString(),
    windowsBuild: release(), hostMemoryGiB: Math.round(totalmem() / 1024 ** 3),
    docker: { cliFound: Boolean(docker), reachable: engine.status === 0, version: fields[0] || null, os: fields[1] || null, cpu: Number(fields[2] || 0), memoryGiB: Math.round(Number(fields[3] || 0) / 1024 ** 3) },
    deployments: [],
    privacy: 'No raw logs, environment variables, CoreConfig, certificate contents, keys, passwords, or enrollment ZIPs were collected.',
  };
  const directory = join(dataRoot, 'installer-deployments');
  let entries = [];
  try { entries = await readdir(directory, { withFileTypes: true }); } catch { /* No records. */ }
  for (const entry of entries) {
    if (!entry.isDirectory() || !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(entry.name)) continue;
    try {
      const deployment = join(directory, entry.name);
      const record = JSON.parse(await readFile(join(deployment, 'installation.json'), 'utf8'));
      if (record.request?.deploymentName !== entry.name) continue;
      const packageBase = resolve(deployment, 'package');
      const packageRoot = resolve(packageBase, record.inspection?.rootDirectory || '.');
      if (packageRoot !== packageBase && !packageRoot.startsWith(packageBase + sep)) continue;
      const certificates = join(packageRoot, 'tak', 'certs', 'files');
      const result = {
        deployment: entry.name, takVersion: record.inspection?.version || null,
        configurationFilePresent: existsSync(join(packageRoot, 'tak', 'CoreConfig.xml')),
        composeFilePresent: existsSync(join(deployment, 'bundle', 'compose.yaml')),
        certificateFilesPresent: Object.fromEntries(['ca.pem', 'truststore-root.p12', 'truststore-root.jks', 'takserver.jks'].map(file => [file, existsSync(join(certificates, file))])),
        containers: [], images: [],
      };
      for (const suffix of ['db', 'server']) {
        const name = `${entry.name}-${suffix}`;
        const inspected = run(['inspect', '--format', '{{json .State}}', name]);
        let state = null;
        try { if (inspected.status === 0) state = JSON.parse(inspected.stdout); } catch { /* Invalid state. */ }
        result.containers.push({ name, found: Boolean(state), status: state?.Status || null, running: state?.Running === true, oomKilled: state?.OOMKilled === true, exitCode: state?.ExitCode ?? null });
      }
      for (const suffix of ['database', 'takserver']) {
        const name = `${entry.name}-${suffix}`;
        const image = run(['image', 'inspect', '--format', '{{.Id}}', name]);
        result.images.push({ name, present: image.status === 0 });
      }
      report.deployments.push(result);
    } catch { report.deployments.push({ deployment: entry.name, recordReadable: false }); }
  }
  return report;
}

module.exports = { collectDiagnostics };
if (require.main === module) {
  (async () => {
    if (process.platform !== 'win32') throw new Error('Run this diagnostic collector on the Windows test machine.');
    console.log('Collecting read-only Docker state and file-presence checks...');
    const report = await collectDiagnostics();
    const directory = join(process.env.LOCALAPPDATA, 'TAKInstaller', 'diagnostics');
    await mkdir(directory, { recursive: true });
    const file = join(directory, `TAK-Installer-diagnostics-${Date.now()}.json`);
    await writeFile(file, JSON.stringify(report, null, 2), { mode: 0o600 });
    console.log(`Read-only diagnostic report saved to:\n${file}\nShare this JSON report with the person supporting the installer.`);
  })().catch(error => { console.error(error.message); process.exitCode = 1; });
}
