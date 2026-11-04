import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { payloadInventory, productionPackages, stageApplication } from '../tools/package-windows.mjs';
import prerequisites from '../packaging/windows/prerequisites.cjs';
import { collectDiagnostics } from '../packaging/windows/collect-diagnostics.cjs';

it('collects container state and file presence without exporting secrets or raw logs', async () => {
  const root = await mkdtemp(join(tmpdir(), 'tak-diagnostics-test-'));
  try {
    const deployment = join(root, 'installer-deployments', 'tak-test-001');
    await mkdir(deployment, { recursive: true });
    await writeFile(join(deployment, 'installation.json'), JSON.stringify({
      request: { deploymentName: 'tak-test-001', sharedCertificatePassword: 'synthetic-private-value' },
      inspection: { version: '5.7', rootDirectory: 'synthetic-package' },
    }));
    const calls = [];
    const report = await collectDiagnostics({ dataRoot: root, docker: 'synthetic-cli', run: args => {
      calls.push(args);
      if (args[0] === 'info') return { status: 0, stdout: 'test|linux|4|4294967296' };
      if (args[0] === 'inspect') return { status: 0, stdout: JSON.stringify({ Status: 'exited', Running: false, ExitCode: 137, OOMKilled: true, Error: 'must-not-export-raw-errors' }) };
      return { status: 1 };
    } });
    expect(report.deployments[0].containers[0].oomKilled).toBe(true);
    expect(report.deployments[0].certificateFilesPresent['truststore-root.p12']).toBe(false);
    expect(JSON.stringify(report)).not.toContain('synthetic-private-value');
    expect(JSON.stringify(report)).not.toContain('must-not-export-raw-errors');
    expect(calls.some(args => args[0] === 'logs' || args.includes('{{json .Config}}'))).toBe(false);
  } finally { await rm(root, { recursive: true, force: true }); }
});

it('requires a ready Linux engine and a sufficiently recent WSL version', () => {
  expect(prerequisites.dockerResultReady({ status: 0, stdout: 'linux\r\n' })).toBe(true);
  expect(prerequisites.dockerResultReady({ status: 0, stdout: 'windows' })).toBe(false);
  expect(prerequisites.dockerResultReady({ status: null, error: 'timeout' })).toBe(false);
  expect(prerequisites.wslVersionReady('WSL version: 2.1.5')).toBe(true);
  expect(prerequisites.wslVersionReady('WSL version: 2.1.4')).toBe(false);
  expect(prerequisites.wslVersionReady('WSL version: 2.6.0'.split('').join('\0'))).toBe(true);
  expect(prerequisites.wslVersionReady('WSL is not installed')).toBe(false);
  expect(prerequisites.composeVersionReady('v2.17.0')).toBe(true);
  expect(prerequisites.composeVersionReady('2.16.9')).toBe(false);
  expect(prerequisites.composeVersionReady('5.1.3')).toBe(true);
});

it('selects only locked production packages', () => {
  expect(productionPackages({ packages: {
    '': {}, 'node_modules/yaml': { version: '1' },
    'node_modules/vitest': { version: '2', dev: true },
    'node_modules/dev-optional': { version: '3', devOptional: true },
  } })).toEqual([{ path: 'node_modules/yaml', version: '1' }]);
});

it('stages an allowlisted app and excludes used deployment state and dev tooling', async () => {
  const scratch = await mkdtemp(join(tmpdir(), 'tak-package-test-'));
  const source = join(scratch, 'source'), target = join(scratch, 'target');
  try {
    for (const folder of ['dist/src/installer', 'dist/tests', 'scripts', 'runtime', 'node_modules/yaml', 'node_modules/vitest']) await mkdir(join(source, folder), { recursive: true });
    const metadata = { type: 'module', version: 'test', scripts: { test: 'vitest' }, devDependencies: { vitest: '1' } };
    await writeFile(join(source, 'package.json'), JSON.stringify(metadata));
    await writeFile(join(source, 'dist/package.json'), JSON.stringify(metadata));
    await writeFile(join(source, 'package-lock.json'), JSON.stringify({ packages: { 'node_modules/yaml': { version: '1' }, 'node_modules/vitest': { version: '1', dev: true } } }));
    await writeFile(join(source, 'node_modules/yaml/package.json'), '{"version":"1"}');
    await writeFile(join(source, 'dist/src/installer/server.js'), '// compiled application');
    for (const file of ['prepare-core-config.ps1', 'create-local-enrollment-artifacts.ps1', 'install-admin-certificate.ps1']) await writeFile(join(source, 'scripts', file), '# synthetic');
    await writeFile(join(source, 'runtime/private-state.json'), 'synthetic private data');
    await writeFile(join(source, '.env'), 'synthetic private data');
    await stageApplication(source, target);
    const inventory = await payloadInventory(target);
    expect(inventory.some(f => /runtime|private-state|\.env|vitest|dist\/tests/.test(f.path))).toBe(false);
    expect(inventory.some(f => f.path === 'dist/src/installer/server.js')).toBe(true);
    expect((await readdir(join(target, 'scripts'))).length).toBe(3);
    expect(JSON.parse(await readFile(join(target, 'package.json'), 'utf8')).devDependencies).toBeUndefined();
    await writeFile(join(source, 'node_modules/yaml/package.json'), '{"version":"wrong"}');
    await expect(stageApplication(source, join(scratch, 'wrong'))).rejects.toThrow(/locked dependency differs/);
  } finally { await rm(scratch, { recursive: true, force: true }); }
});
