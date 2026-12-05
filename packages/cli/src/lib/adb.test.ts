import { execFile } from 'child_process';
import { adbNotFoundMessage, isAdbNotFound } from './adb';

test('a missing adb binary is recognized from the spawn error', async () => {
  const err = await new Promise<Error | null>((resolve) =>
    execFile('lim-no-such-adb-on-path', ['connect', '127.0.0.1:5555'], (e) => resolve(e)),
  );
  expect(isAdbNotFound(err)).toBe(true);
});

test('adb that ran and failed is not mistaken for a missing one', () => {
  expect(isAdbNotFound(Object.assign(new Error('Command failed'), { code: 1 }))).toBe(false);
  expect(isAdbNotFound(new Error('handshake failed'))).toBe(false);
});

test('the message names where adb was looked for', () => {
  expect(adbNotFoundMessage('adb')).toMatch(/^adb was not found on your PATH/);
  expect(adbNotFoundMessage('/opt/adb')).toMatch(/^adb was not found at \/opt\/adb/);
});
