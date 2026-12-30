import { APIError, NotFoundError, PermissionDeniedError } from '@limrun/api';
import { BaseCommand } from './base-command';
import { loadLastXcodeInstance, registerCreatedInstance } from './lib/config';
import { envInstanceTarget } from './lib/set-instance';

jest.mock('./lib/config', () => ({
  ...jest.requireActual('./lib/config'),
  loadLastXcodeInstance: jest.fn(),
  registerCreatedInstance: jest.fn(),
}));
jest.mock('./lib/set-instance', () => ({ envInstanceTarget: jest.fn() }));

const sandbox = { id: 'xcode_euna_01h455vb4pex5vsknk084sn02q', type: 'xcode' as const };
const oldSimulator = 'ios_euna_01h455vb4pex5vsknk084sn02q';
const newSimulator = { metadata: { id: 'ios_euna_01h455vb4pex5vsknk084sn02r' } };

class TestCommand extends BaseCommand {
  // The sandbox reports its simulator as attached whether or not it still runs.
  attachedId = oldSimulator;
  getIos = jest.fn();
  attachNewSimulator = jest.fn(async () => ({ simulator: newSimulator }));
  async run(): Promise<void> {}
  protected override info(): void {}
  protected override get client(): BaseCommand['client'] {
    return { iosInstances: { get: this.getIos } } as unknown as BaseCommand['client'];
  }
  protected override async resolveXcodeClient() {
    return {
      getSimulator: async () => ({ attached: true, simulator: { iosInstanceId: this.attachedId } }),
      attachNewSimulator: this.attachNewSimulator,
    } as unknown as Awaited<ReturnType<BaseCommand['resolveXcodeClient']>>;
  }
  resolve(flags: Record<string, unknown> = {}, id?: string) {
    this.setParsedFlags({ 'no-snapshot': true, ...flags });
    return this.resolveSimulatorBackedXcodeTargetOrCreate(id);
  }
}

function command(state: string): TestCommand {
  const cmd = new TestCommand([], {} as never);
  Object.assign(cmd, { getCommandParts: () => ['xcode', 'build'] });
  cmd.getIos.mockResolvedValue({ status: { state } });
  return cmd;
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(envInstanceTarget).mockReturnValue(null);
  jest.mocked(loadLastXcodeInstance).mockReturnValue(sandbox as never);
});

test.each(['terminated', 'terminating'])(
  '--ios keeps the remembered sandbox and attaches a new simulator when the old one is %s',
  async (state) => {
    const cmd = command(state);
    await expect(cmd.resolve()).resolves.toEqual(sandbox);
    expect(cmd.attachNewSimulator).toHaveBeenCalledTimes(1);
    expect(registerCreatedInstance).toHaveBeenCalledWith(newSimulator);
  },
);

test('--ios keeps a simulator that still runs', async () => {
  const cmd = command('ready');
  await expect(cmd.resolve()).resolves.toEqual(sandbox);
  expect(cmd.attachNewSimulator).not.toHaveBeenCalled();
});

test('--ios keeps a simulator that runs inside a macOS instance', async () => {
  const cmd = command('terminated');
  cmd.attachedId = 'macos_euna_01h455vb4pex5vsknk084sn02q';
  await expect(cmd.resolve()).resolves.toEqual(sandbox);
  expect(cmd.attachNewSimulator).not.toHaveBeenCalled();
});

test.each([
  ['belongs to another organization', new NotFoundError(404, {}, undefined, new Headers()), 0],
  ['cannot be looked up without a login', new PermissionDeniedError(403, {}, undefined, new Headers()), 0],
  ['cannot be looked up now', new APIError(503, {}, 'unavailable', new Headers()), 1],
])('--ios keeps an attached simulator that %s', async (_, err, warnings) => {
  const cmd = command('ready');
  const warn = jest.spyOn(cmd, 'warn').mockImplementation(((input: string) => input) as never);
  cmd.getIos.mockRejectedValue(err);
  await expect(cmd.resolve()).resolves.toEqual(sandbox);
  expect(cmd.attachNewSimulator).not.toHaveBeenCalled();
  expect(warn).toHaveBeenCalledTimes(warnings);
});

test.each([
  ['--no-create', (cmd: TestCommand) => cmd.resolve({ create: false })],
  ['--id', (cmd: TestCommand) => cmd.resolve({}, sandbox.id)],
  [
    'an env pin',
    (cmd: TestCommand) => {
      jest.mocked(envInstanceTarget).mockReturnValue(sandbox as never);
      return cmd.resolve();
    },
  ],
])('--ios with %s fails when the attached simulator has ended', async (_, resolve) => {
  const cmd = command('terminated');
  await expect(resolve(cmd)).rejects.toThrow('running simulator attached');
  expect(cmd.attachNewSimulator).not.toHaveBeenCalled();
});
