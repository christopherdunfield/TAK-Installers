import { expect, it } from 'vitest';
import { join } from 'node:path';
import { debianVersion } from '../tools/package-deb.mjs';
import launcher from '../packaging/linux/launcher.cjs';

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
