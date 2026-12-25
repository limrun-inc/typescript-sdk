import os from 'os';
import path from 'path';
import Limrun, { NotFoundError } from '@limrun/api';
import { nodeProxyTransport } from '@limrun/api/internal/proxy-transport';
import { BaseCommand } from './base-command';
import { clearLastInstanceId, loadLastGradleInstance, loadLastXcodeInstance } from './lib/config';

jest.mock('./lib/config', () => ({
  ...jest.requireActual('./lib/config'),
  loadLastGradleInstance: jest.fn(),
  loadLastXcodeInstance: jest.fn(),
  clearLastInstanceId: jest.fn(),
  registerCreatedInstance: jest.fn(),
}));
jest.mock('./lib/daemon', () => ({ ...jest.requireActual('./lib/daemon'), stopDaemon: jest.fn() }));

type Platform = 'xcode' | 'gradle';
const ids = {
  xcode: 'xcode_euna_01h455vb4pex5vsknk084sn02q',
  gradle: 'gradle_euna_01h455vb4pex5vsknk084sn02q',
};
const outOfMemory = {
  state: 'terminated',
  terminationReason: 'OutOfMemory',
  errorMessage: "the instance's workload ended",
};

const notFound = (message: string) => () =>
  Promise.reject(new NotFoundError(404, { message }, undefined, new Headers()));

class TestCommand extends BaseCommand {
  record = jest.fn();
  replace = jest.fn();
  infoLines: string[] = [];
  private api = new Limrun({ apiKey: 'test-key' });

  constructor(private platform: Platform) {
    super([], {} as never);
    Object.assign(this, {
      getCommandParts: () => [platform, 'run'],
      createReplacementInstance: this.replace,
      _parsedFlags: {},
    });
    this.api.xcodeInstances.get = this.record;
    this.api.gradleInstances.get = this.record;
  }
  async run(): Promise<void> {}
  protected override info(message = ''): void {
    this.infoLines.push(message);
  }
  protected override get client(): BaseCommand['client'] {
    return this.api;
  }
  work<T>(call: (client: any) => Promise<T>, id?: string): Promise<T> {
    return this.withAuth(async () => {
      const { client } = await this.resolveBuildToolClient(this.platform, id, 'existing');
      return call(client);
    });
  }
}

const originalFetch = nodeProxyTransport.fetch;
beforeEach(() => {
  jest.clearAllMocks();
  const remembered = { apiUrl: 'https://sandbox.example.test', token: 'sandbox-token' };
  jest
    .mocked(loadLastXcodeInstance)
    .mockReturnValue({ ...remembered, id: ids.xcode, type: 'xcode' } as never);
  jest
    .mocked(loadLastGradleInstance)
    .mockReturnValue({ ...remembered, id: ids.gradle, type: 'gradle' } as never);
  nodeProxyTransport.fetch = jest.fn(async () => new Response('404 page not found', { status: 404 }));
});
afterEach(() => {
  nodeProxyTransport.fetch = originalFetch;
});

const localPath = path.join(os.tmpdir(), 'lim-gone-instance.txt');
const emulator = { apiUrl: 'https://emulator.example.test', token: 'emulator-token' };
const calls: [string, Platform, (client: any) => Promise<unknown>][] = [
  ['command', 'xcode', async (client) => client.run('ls')],
  ['command', 'gradle', async (client) => client.run('ls')],
  ['variable listing', 'xcode', (client) => client.getEnv()],
  ['variable listing', 'gradle', (client) => client.getEnv()],
  ['file download', 'xcode', (client) => client.pullFile('a.txt', localPath)],
  ['file download', 'gradle', (client) => client.pullFile('a.txt', localPath)],
  ['emulator attachment', 'gradle', (client) => client.attachEmulator(emulator)],
];

// These calls need what the ended instance held, so an empty replacement would not serve them.
test.each(calls)('a %s on an ended %s instance says why it ended', async (_name, platform, call) => {
  const cmd = new TestCommand(platform);
  cmd.record.mockResolvedValue({ status: outOfMemory });
  await expect(cmd.work(call)).rejects.toThrow(
    `Instance ${ids[platform]} has ended (OutOfMemory: the instance's workload ended). Local session`,
  );
  expect(clearLastInstanceId).toHaveBeenCalledWith(ids[platform]);
  expect(cmd.replace).not.toHaveBeenCalled();
});

test.each([
  ['the instance is running', () => Promise.resolve({ status: { state: 'ready' } })],
  ['the API cannot answer', () => Promise.reject(new Error('management connection failed'))],
  ['the key cannot see the instance', notFound('not found')],
])('a 404 stays as it is when %s', async (_name, record) => {
  const cmd = new TestCommand('gradle');
  cmd.record.mockImplementation(record);
  await expect(cmd.work((client) => client.pullFile('missing.txt', localPath))).rejects.toThrow(
    'Download failed: 404 404 page not found',
  );
  expect(clearLastInstanceId).not.toHaveBeenCalled();
});

describe('a command that can run on a new instance', () => {
  const sync = notFound('folder-sync http failed: 404');

  test('says why the remembered instance ended when it replaces it', async () => {
    const cmd = new TestCommand('gradle');
    const replacement = 'gradle_euna_01h455vb4pex5vsknk084sn02r';
    cmd.record.mockImplementation(async (id: string) => ({
      metadata: { id },
      status: id === replacement ? { state: 'ready', ...emulator } : outOfMemory,
    }));
    cmd.replace.mockResolvedValue({ id: replacement, type: 'gradle' });
    await expect(
      cmd.work(jest.fn<Promise<unknown>, [any]>().mockImplementationOnce(sync).mockResolvedValue('done')),
    ).resolves.toBe('done');
    expect(cmd.infoLines.join('\n')).toContain(
      `Instance ${ids.gradle} has ended (OutOfMemory: the instance's workload ended). Created replacement instance ${replacement}.`,
    );
  });

  test('says why an instance named by ID ended', async () => {
    const cmd = new TestCommand('gradle');
    cmd.record.mockResolvedValue({
      metadata: { id: ids.gradle },
      status: { ...outOfMemory, ...emulator },
    });
    await expect(cmd.work(sync, ids.gradle)).rejects.toThrow(
      `Instance ${ids.gradle} has ended (OutOfMemory: the instance's workload ended). An instance named with --id`,
    );
    expect(cmd.replace).not.toHaveBeenCalled();
  });
});
