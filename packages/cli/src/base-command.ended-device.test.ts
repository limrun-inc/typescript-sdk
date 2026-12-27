import http from 'http';
import type { AddressInfo } from 'net';
import { Errors } from '@oclif/core';
import Limrun, { NotFoundError, SessionStreamLostError } from '@limrun/api';
import { startTcpTunnel } from '@limrun/api/tunnel';
import { BaseCommand } from './base-command';
import GradleAttachEmulator from './commands/gradle/attach-emulator';
import {
  clearLastInstanceId,
  loadLastAndroidInstance,
  loadLastChromeInstance,
  loadLastIosInstance,
  loadLastMacosInstance,
  loadLastWindowsInstance,
} from './lib/config';
import { stopDaemon } from './lib/daemon';
import { getAndroidInstanceClient, getIosInstanceClient } from './lib/instance-client-factory';
import { InstanceConnectionLostError } from './lib/instance-connection-lost';

jest.mock('./lib/config', () => ({
  ...jest.requireActual('./lib/config'),
  loadLastAndroidInstance: jest.fn(),
  loadLastChromeInstance: jest.fn(),
  loadLastIosInstance: jest.fn(),
  loadLastMacosInstance: jest.fn(),
  loadLastWindowsInstance: jest.fn(),
  clearLastInstanceId: jest.fn(),
}));
jest.mock('./lib/daemon', () => ({ ...jest.requireActual('./lib/daemon'), stopDaemon: jest.fn() }));

const platforms = ['ios', 'android', 'macos', 'windows', 'chrome'] as const;
type Platform = (typeof platforms)[number];
const remembered = {
  ios: jest.mocked(loadLastIosInstance),
  android: jest.mocked(loadLastAndroidInstance),
  macos: jest.mocked(loadLastMacosInstance),
  windows: jest.mocked(loadLastWindowsInstance),
  chrome: jest.mocked(loadLastChromeInstance),
};
const idOf = (platform: string) => `${platform}_euna_01h455vb4pex5vsknk084sn02q`;
const ended = { status: { state: 'terminated', terminationReason: 'InactivityTimeout' } };

class TestCommand extends BaseCommand {
  record = jest.fn();
  replace = jest.fn();
  private api = new Limrun({ apiKey: 'test-key' });

  constructor(private platform: Platform) {
    super([], {} as never);
    Object.assign(this, {
      getCommandParts: () => [platform, 'tap'],
      createReplacementInstance: this.replace,
      _parsedFlags: {},
    });
    this.api[`${platform}Instances`].get = this.record;
  }
  async run(): Promise<void> {}
  protected override get client(): BaseCommand['client'] {
    return this.api;
  }
  connect(): Promise<unknown> {
    return this.withAuth(async (): Promise<unknown> => {
      if (this.platform === 'ios') return getIosInstanceClient(this.api, this.resolveIosInstance(undefined));
      if (this.platform === 'android')
        return getAndroidInstanceClient(this.api, this.resolveAndroidInstance(undefined));
      return this.resolvePlatformClient(this.platform, undefined);
    });
  }
  work(call: (target: { apiUrl?: string; token?: string }) => Promise<unknown>): Promise<unknown> {
    return this.withAuth(async () => call(this.resolveIosInstance(undefined)));
  }
}

let server: http.Server;
beforeAll(async () => {
  // What the instance's address answers once the instance is gone.
  server = http.createServer((_request, response) => response.writeHead(404).end('404 page not found'));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
});
afterAll(() => new Promise((resolve) => server.close(resolve)));
beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, 'error').mockImplementation(() => {});
  const apiUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  for (const platform of platforms)
    remembered[platform].mockReturnValue({
      id: idOf(platform),
      type: platform,
      apiUrl,
      token: 'device-token',
    } as never);
});
afterEach(() => jest.restoreAllMocks());

test.each(platforms)('a command on an ended %s instance says why it ended', async (platform) => {
  const cmd = new TestCommand(platform);
  cmd.record.mockResolvedValue(ended);
  await expect(cmd.connect()).rejects.toThrow(`Instance ${idOf(platform)} has ended (InactivityTimeout).`);
  expect(clearLastInstanceId).toHaveBeenCalledWith(idOf(platform));
  expect(cmd.replace).not.toHaveBeenCalled();
});

test('a port forward to an ended instance says why it ended', async () => {
  const cmd = new TestCommand('ios');
  cmd.record.mockResolvedValue(ended);
  const forward = cmd.work(({ apiUrl, token }) =>
    startTcpTunnel(apiUrl!.replace('http', 'ws'), token!, '127.0.0.1', 0, { mode: 'multiplexed' }),
  );
  await expect(forward).rejects.toThrow('has ended (InactivityTimeout).');
});

describe.each([
  new Errors.CLIError('gradle build failed with exit code -1', { exit: -1 }),
  new Errors.ExitError(-1),
  new Error('Connection closed'),
  new Error('Could not start an app log capture: Connection closed'),
  new Error('DevTools connection closed'),
  new Error('Reverse tunnel WebSocket closed before ready: 1006'),
  new Error('Pull of /tmp/a failed: 404 404 page not found'),
  new Error('WebSocket is not connected or connection is not open.'),
  new InstanceConnectionLostError('Port forward disconnected.'),
  new SessionStreamLostError('performance stream kept failing'),
])('a command that fails with "%s"', (lost) => {
  const fail = () => Promise.reject(lost);

  test('says why its instance ended, and stops the session', async () => {
    const cmd = new TestCommand('ios');
    cmd.record.mockResolvedValue(ended);
    await expect(cmd.work(fail)).rejects.toMatchObject({
      message: expect.stringContaining('has ended (InactivityTimeout).'),
      oclif: { exit: lost instanceof Errors.CLIError ? -1 : 2 },
    });
    expect(stopDaemon).toHaveBeenCalledWith(idOf('ios'));
  });

  test('keeps its error and the session while its instance runs', async () => {
    const cmd = new TestCommand('ios');
    cmd.record.mockResolvedValue({ status: { state: 'ready' } });
    await expect(cmd.work(fail)).rejects.toBe(lost);
    expect(stopDaemon).not.toHaveBeenCalled();
  });
});

test('a tunnel to an instance that its own command created says why it ended', async () => {
  const cmd = new TestCommand('ios');
  jest.spyOn(cmd as any, 'wasCreatedThisRun').mockReturnValue(true);
  cmd.record.mockResolvedValue(ended);
  const lost = new InstanceConnectionLostError('Remote-execution tunnel could not be re-established');
  await expect(cmd.work(() => Promise.reject(lost))).rejects.toThrow('has ended (InactivityTimeout).');
});

test('a command that deletes the instance it created keeps the error that made it do so', async () => {
  const cmd = new TestCommand('ios');
  cmd['_instancesCreatedThisRun'].add(idOf('ios'));
  // The delete works even when its answer never arrives.
  cmd['client'].iosInstances.delete = jest.fn().mockRejectedValue(new Error('timeout'));
  cmd.record.mockResolvedValue(ended);
  const cause = new Error('Remote-execution stack failed to start: connection closed');
  const start = cmd.work(async () => {
    await cmd['deleteCreatedInstance'](idOf('ios'));
    throw cause;
  });
  await expect(start).rejects.toBe(cause);
});

test('an instance that ended with a lost connection is still replaced', async () => {
  const cmd = new TestCommand('ios');
  const gone = new NotFoundError(
    404,
    { message: `Instance ${idOf('ios')} has ended (Failed: Unexpected server response: 404)` },
    undefined,
    new Headers(),
  );
  cmd.record.mockResolvedValue(ended);
  cmd.replace.mockResolvedValue({ id: idOf('ios') });
  await expect(cmd.work(jest.fn().mockRejectedValueOnce(gone).mockResolvedValueOnce('done'))).resolves.toBe(
    'done',
  );
  expect(cmd.replace).toHaveBeenCalledWith(idOf('ios'));
});

test('gradle attach-emulator creates nothing when the remembered emulator is gone', async () => {
  const emulator = idOf('android');
  remembered.android.mockReturnValue({ id: emulator, type: 'android' } as never);
  const cmd = new GradleAttachEmulator([], {
    runHook: async () => ({ successes: [], failures: [] }),
  } as never);
  const replace = jest.fn();
  const get = jest
    .fn()
    .mockRejectedValue(
      new NotFoundError(404, { message: `instance ${emulator} is not found` }, undefined, new Headers()),
    );
  Object.assign(cmd, {
    getCommandParts: () => ['gradle', 'attach-emulator'],
    createReplacementInstance: replace,
  });
  Object.defineProperty(cmd, 'client', { value: { androidInstances: { get } } });
  await expect(cmd.run()).rejects.toThrow(`Instance ${emulator} was not found. Local session`);
  expect(replace).not.toHaveBeenCalled();
});
