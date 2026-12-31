import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'lim-telemetry-command-'));
jest.spyOn(os, 'homedir').mockReturnValue(home);

import { clearApiKey } from '../../lib/config';
import { buildTelemetryRequest, resetTelemetryIdentity } from '../../lib/telemetry';
import TelemetryDisable from './disable';
import TelemetryEnable from './enable';

const run = (command: typeof TelemetryDisable | typeof TelemetryEnable) =>
  command.run(['--quiet'], path.resolve(__dirname, '../../..'));
const request = () =>
  buildTelemetryRequest('cli_auth_started', {}, { endpoint: 'https://example.com', projectKey: 'phc_test' });

beforeEach(() => {
  jest.replaceProperty(process, 'env', { PATH: process.env['PATH'], HOME: home });
  jest.spyOn(console, 'log').mockImplementation(() => {});
});
afterAll(() => fs.rmSync(home, { recursive: true, force: true }));

test('disable outlives a logout, and enable undoes it', async () => {
  expect(request()).toBeDefined();
  await run(TelemetryDisable);
  expect(request()).toBeUndefined();

  // What `lim logout` clears.
  clearApiKey();
  resetTelemetryIdentity();
  expect(request()).toBeUndefined();

  await run(TelemetryEnable);
  expect(request()).toBeDefined();
});

test('sends nothing when the config that may hold the opt-out cannot be read', () => {
  fs.writeFileSync(path.join(home, '.lim', 'config.yaml'), 'telemetry: [disabled');
  expect(request()).toBeUndefined();
});
