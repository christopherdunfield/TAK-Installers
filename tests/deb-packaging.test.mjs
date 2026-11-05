import { expect, it } from 'vitest';
import { join } from 'node:path';
import { debianVersion, targetRuntime } from '../tools/package-deb.mjs';
import launcher from '../packaging/linux/launcher.cjs';

it('pairs each package architecture with its verified runtime and rejects mismatches', () => {
  for (const [architecture, nodeArchitecture] of [['amd64', 'x64'], ['arm64', 'arm64']]) {
    const runtime = targetRuntime(architecture);
    expect(runtime.nodeArchitecture).toBe(nodeArchitecture);
    expect(runtime.archive).toContain(`linux-${nodeArchitecture}.tar.xz`);
    expect(runtime.sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(() => launcher.validateArchitecture('linux', nodeArchitecture, { architecture, nodeArchitecture })).not.toThrow();
    expect(() => launcher.validateArchitecture('linux', nodeArchitecture === 'x64' ? 'arm64' : 'x64', { architecture, nodeArchitecture })).toThrow(/requires Ubuntu/);
  }
  expect(() => targetRuntime('armhf')).toThrow(/Supported/);
  expect(() => targetRuntime('__proto__')).toThrow(/Supported/);
  expect(() => launcher.validateArchitecture('linux', 'arm64', { architecture: 'amd64', nodeArchitecture: 'arm64' })).toThrow(/metadata/);
});

it('orders the Debian alpha before the stable release', () => {
  expect(debianVersion('0.4.0-alpha.0')).toBe('0.4.0~alpha.0-1');
  expect(debianVersion('0.4.0')).toBe('0.4.0-1');
  expect(() => debianVersion('../bad')).toThrow();
});
it('uses an absolute per-user XDG data directory', () => {
  expect(launcher.dataDirectory({}, '/home/test')).toBe(join('/home/test', '.local', 'share', 'tak-installer'));
  expect(launcher.dataDirectory({ XDG_DATA_HOME: '/private/test' }, '/home/test')).toBe(join('/private/test', 'tak-installer'));
  expect(() => launcher.dataDirectory({ XDG_DATA_HOME: 'relative' }, '/home/test')).toThrow(/absolute/);
});
it('requires Docker access and Compose support for inline builds without changing the machine', () => {
  const calls = [];
  const run = (program, args) => {
    calls.push([program, args]);
    return { status: 0, stdout: program === 'docker' ? (args[0] === 'info' ? 'linux' : '2.17.0') : 'ready' };
  };
  launcher.prerequisites(run);
  expect(calls.some(([program]) => ['sudo', 'apt', 'usermod', 'systemctl'].includes(program))).toBe(false);
  expect(() => launcher.prerequisites(() => ({ status: 1, stdout: '' }))).toThrow(/Missing/);
  expect(() => launcher.prerequisites((program, args) => args[0] === 'info' ? { status: 1, stdout: '' } : run(program, args))).toThrow(/tak-installer-setup/);
  expect(launcher.composeReady('2.16.9')).toBe(false);
  expect(launcher.composeReady('2.17.0')).toBe(true);
  expect(launcher.composeReady('5.0.0')).toBe(true);
});
