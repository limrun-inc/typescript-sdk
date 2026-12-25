import fs from 'fs';
import os from 'os';
import path from 'path';
import { EventEmitter } from 'events';
import IosSimctl from './simctl';
import { getIosInstanceClient } from '../../lib/instance-client-factory';

jest.mock('../../lib/instance-client-factory', () => ({
  getIosInstanceClient: jest.fn(),
  setSessionAutoStart: jest.fn(),
}));

function execution() {
  const emitter = new EventEmitter() as EventEmitter & { wait: () => Promise<unknown> };
  emitter.wait = async () => ({ code: 0, stdout: '', stderr: '' });
  setImmediate(() => emitter.emit('exit', 0));
  return emitter;
}

function setup(argv: string[]) {
  const client = {
    simctl: jest.fn(() => execution()),
    pushFile: jest.fn(async (_local: string, name: string) => `/files/${name}`),
    deleteFile: jest.fn(async () => {}),
  };
  jest.mocked(getIosInstanceClient).mockResolvedValue({ client, disconnect: jest.fn() } as never);
  const command = Object.assign(Object.create(IosSimctl.prototype), {
    parsePassthrough: async () => ({ argv, flags: { id: 'ios_test' } }),
    ensureSecretPermissions: jest.fn().mockResolvedValue(undefined),
    setParsedFlags: jest.fn(),
    withAuth: async (run: () => Promise<void>) => run(),
    resolveIosInstance: () => ({ id: 'ios_test', type: 'ios' }),
  });
  Object.defineProperty(command, 'client', { value: {} });
  return { command, client };
}

let dir: string;
beforeEach(() => {
  jest.clearAllMocks();
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lim-simctl-cmd-'));
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

test('addmedia uploads local files and removes the copies afterwards', async () => {
  const image = path.join(dir, 'receipt.jpg');
  fs.writeFileSync(image, 'jpg');
  const { command, client } = setup(['addmedia', 'booted', image, '/remote/already-there.jpg']);
  await command.run();
  const remote = (client.simctl.mock.calls[0] as unknown as [string[]])[0];
  expect(remote[0]).toBe('addmedia');
  expect(remote[1]).toBe('booted');
  expect(remote[2]).toMatch(/^\/files\/limrun-simctl-media-.*receipt\.jpg$/);
  expect(remote[3]).toBe('/remote/already-there.jpg');
  expect(client.deleteFile).toHaveBeenCalledWith(remote[2]!.slice('/files/'.length));
});

test('push uploads a local payload', async () => {
  const payload = path.join(dir, 'payload.apns');
  fs.writeFileSync(payload, '{"aps":{}}');
  const { command, client } = setup(['push', 'booted', 'com.example.app', payload]);
  await command.run();
  const remote = (client.simctl.mock.calls[0] as unknown as [string[]])[0];
  expect(remote.slice(0, 3)).toEqual(['push', 'booted', 'com.example.app']);
  expect(remote[3]).toMatch(/^\/files\/limrun-simctl-push-.*payload\.apns$/);
});
