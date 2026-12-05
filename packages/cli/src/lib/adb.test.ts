import fs from 'fs';
import os from 'os';
import path from 'path';
import { adbAvailable, adbMissingMessage } from './adb';

test('a binary that does not exist is unavailable', async () => {
  await expect(adbAvailable(path.join(os.tmpdir(), 'lim-no-such-adb'))).resolves.toBe(false);
  await expect(adbAvailable('lim-no-such-adb-on-path')).resolves.toBe(false);
});

test('a binary that starts is available even when it exits non-zero', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lim-adb-'));
  const fake = path.join(dir, 'adb');
  fs.writeFileSync(fake, '#!/bin/sh\nexit 3\n', { mode: 0o755 });
  try {
    await expect(adbAvailable(fake)).resolves.toBe(true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the message names where adb was looked for', () => {
  expect(adbMissingMessage('adb')).toMatch(/not found on your PATH/);
  expect(adbMissingMessage('/opt/adb')).toMatch(/not found at \/opt\/adb/);
});
