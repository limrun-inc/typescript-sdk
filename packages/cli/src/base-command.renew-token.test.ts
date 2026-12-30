import fs from 'fs';
import os from 'os';
import path from 'path';

const OTHER = 'xcode_euna_01m02anjqredzr42pcn8s8jx90';
const DEFAULT = 'xcode_euna_01m02anjqredzr42pcn8s8jx91';

function instanceToken(secondsLeft: number): string {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const exp = Math.floor(Date.now() / 1000) + secondsLeft;
  return `lim_st_${encode({ alg: 'EdDSA' })}.${encode({ iss: 'limrun', exp })}.signature`;
}

const instance = (id: string, token: string) =>
  ({
    metadata: { id },
    spec: {},
    status: { state: 'ready', apiUrl: `https://node.example/${id}`, token },
  }) as never;

describe('renewing the token of an instance another folder remembers', () => {
  let home: string;
  let config: typeof import('./lib/config');
  let BaseCommand: typeof import('./base-command').BaseCommand;
  let AttachSimulator: typeof import('./commands/xcode/attach-simulator').default;

  beforeEach(() => {
    home = fs.mkdtempSync(path.join(os.tmpdir(), 'lim-'));
    jest.spyOn(os, 'homedir').mockReturnValue(home);
    jest.isolateModules(() => {
      config = require('./lib/config');
      BaseCommand = require('./base-command').BaseCommand;
      AttachSimulator = require('./commands/xcode/attach-simulator').default;
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
    delete process.env['LIM_WORKSPACE'];
    fs.rmSync(home, { recursive: true, force: true });
  });

  /** Runs a command's lookup of the instance, which renews its expired token. */
  async function renew(fresh: string): Promise<void> {
    class TestCommand extends BaseCommand {
      async run(): Promise<void> {}
      resolve = (target: import('./lib/config').LastXcodeInstance) => this.resolveXcodeClient(target);
    }
    const command = new TestCommand([], {} as never);
    const xcodeInstances = { get: async () => instance(OTHER, fresh), createClient: async () => ({}) };
    Object.defineProperty(command, 'client', { value: { xcodeInstances } });
    await command.resolve(config.loadXcodeInstanceCache(OTHER)!);
  }

  it("keeps the folder's default instance", async () => {
    process.env['LIM_WORKSPACE'] = 'other-folder';
    config.registerCreatedInstance(instance(OTHER, instanceToken(-3600)));
    process.env['LIM_WORKSPACE'] = 'this-folder';
    config.registerCreatedInstance(instance(DEFAULT, instanceToken(3600)));

    const fresh = instanceToken(3600);
    await renew(fresh);

    expect(config.loadXcodeInstanceCache(OTHER)?.token).toBe(fresh);
    expect(config.loadLastXcodeInstance()?.id).toBe(DEFAULT);
  });

  it('keeps a default instance chosen while the command ran', async () => {
    class TestCommand extends BaseCommand {
      async run(): Promise<void> {}
      resolve = (target: import('./lib/config').LastXcodeInstance) => this.resolveXcodeClient(target);
    }
    const command = new TestCommand([], {} as never);
    const fresh = instanceToken(3600);
    const createClient = jest.fn(async (_options: { token: () => Promise<string> }) => ({}));
    const get = jest.fn(async () => instance(OTHER, instanceToken(30)));
    Object.defineProperty(command, 'client', { value: { xcodeInstances: { get, createClient } } });
    await command.resolve({ id: OTHER, type: 'xcode' });
    config.registerCreatedInstance(instance(DEFAULT, instanceToken(3600)));

    get.mockResolvedValue(instance(OTHER, fresh));
    expect(await createClient.mock.calls[0]![0].token()).toBe(fresh);
    expect(config.loadLastXcodeInstance()?.id).toBe(DEFAULT);
  });

  it('keeps the simulator of a folder that attaches another one', async () => {
    const simulator = 'ios_euna_01m02anjqredzr42pcn8s8jx90';
    process.env['LIM_WORKSPACE'] = 'other-folder';
    config.registerCreatedInstance(instance(simulator, instanceToken(-3600)));
    process.env['LIM_WORKSPACE'] = 'this-folder';
    const pinned = {
      id: 'ios_local_1',
      type: 'ios' as const,
      apiUrl: 'https://pinned.example/api',
      token: 't',
    };
    config.setLastInstance(pinned);

    const fresh = instanceToken(3600);
    const attachSimulator = jest.fn(async () => ({}));
    const command = new AttachSimulator([], {} as never);
    Object.assign(command, {
      parse: async () => ({ args: { simulatorId: simulator }, flags: { id: OTHER, json: true } }),
      setParsedFlags: () => {},
      withAuth: (run: () => Promise<void>) => run(),
      resolveXcodeTarget: async () => ({ id: OTHER, type: 'xcode' }),
      resolveXcodeClient: async () => ({ attachSimulator }),
      info: () => {},
      outputJson: () => {},
    });
    const iosInstances = { get: async () => instance(simulator, fresh) };
    Object.defineProperty(command, 'client', { value: { iosInstances } });
    await command.run();

    expect(attachSimulator).toHaveBeenCalled();
    expect(config.loadLastIosInstance()).toEqual(pinned);
    expect(config.loadIosInstanceCache(simulator)?.token).toBe(fresh);
  });

  it('leaves a target set by URL and token for the same instance in another folder as it is', async () => {
    process.env['LIM_WORKSPACE'] = 'api-folder';
    config.registerCreatedInstance(instance(OTHER, instanceToken(-3600)));
    process.env['LIM_WORKSPACE'] = 'pinned-folder';
    const pinned = {
      id: OTHER,
      type: 'xcode' as const,
      apiUrl: 'https://pinned.example/api',
      token: instanceToken(60),
    };
    config.setLastInstance(pinned);

    const fresh = instanceToken(3600);
    await renew(fresh);

    expect(config.loadLastXcodeInstance()).toEqual(pinned);
    process.env['LIM_WORKSPACE'] = 'api-folder';
    expect(config.loadLastXcodeInstance()?.token).toBe(fresh);
  });
});
