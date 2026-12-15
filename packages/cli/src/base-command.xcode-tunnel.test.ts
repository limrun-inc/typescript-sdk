import { BaseCommand } from './base-command';
import { loadLastXcodeInstance, registerCreatedInstance } from './lib/config';
import { envInstanceTarget } from './lib/set-instance';

jest.mock('./lib/config', () => ({
  ...jest.requireActual('./lib/config'),
  loadLastXcodeInstance: jest.fn(),
  registerCreatedInstance: jest.fn(),
}));
jest.mock('./lib/set-instance', () => ({ envInstanceTarget: jest.fn() }));

const remembered = { id: 'xcode_euna_remembered', type: 'xcode' as const };
const created = { id: 'xcode_euna_created', type: 'xcode' as const };

class TestCommand extends BaseCommand {
  create = jest.fn().mockResolvedValue({ metadata: { id: created.id } });
  async run(): Promise<void> {}
  protected override info(): void {}
  protected override get client(): BaseCommand['client'] {
    return { xcodeInstances: { create: this.create } } as unknown as BaseCommand['client'];
  }
  // Every sandbox here already has a simulator, and attaching one names a fresh simulator.
  protected override async resolveXcodeClient() {
    return {
      getSimulator: async () => ({ attached: true }),
      attachNewSimulator: async () => ({ simulator: { metadata: { id: 'ios_euna_simulator' } } }),
    } as unknown as Awaited<ReturnType<BaseCommand['resolveXcodeClient']>>;
  }
  resolve(flags: Record<string, unknown>, id?: string) {
    this.setParsedFlags({ 'no-snapshot': true, ...flags });
    return this.resolveXcodeTargetOrCreate(id);
  }
  resolveSimulatorBacked(flags: Record<string, unknown>, id?: string) {
    this.setParsedFlags({ 'no-snapshot': true, ...flags });
    return this.resolveSimulatorBackedXcodeTargetOrCreate(id);
  }
}

function command(): TestCommand {
  const cmd = new TestCommand([], {} as never);
  Object.assign(cmd, { getCommandParts: () => ['xcode', 'build'] });
  return cmd;
}

// The CLI reads a created instance back from the workspace's record.
function remember(target: object) {
  jest.mocked(loadLastXcodeInstance).mockReturnValue(target as never);
  jest.mocked(registerCreatedInstance).mockImplementation((() => {
    jest.mocked(loadLastXcodeInstance).mockReturnValue(created as never);
  }) as never);
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(envInstanceTarget).mockReturnValue(null);
  remember(remembered);
});

test('a remembered sandbox serves a build that names no tunnel', async () => {
  const cmd = command();
  await expect(cmd.resolve({})).resolves.toEqual(remembered);
  expect(cmd.create).not.toHaveBeenCalled();
});

test('--tunnel creates a sandbox that names it when the remembered one names none', async () => {
  const cmd = command();
  await expect(cmd.resolve({ tunnel: 'corp-network' })).resolves.toEqual(created);
  expect(cmd.create).toHaveBeenCalledWith({
    wait: true,
    spec: { role: { permissions: [] }, tunnel: 'corp-network' },
  });
});

test.each([
  ['a build', (cmd: TestCommand, tunnel: string) => cmd.resolve({ tunnel })],
  ['a test', (cmd: TestCommand, tunnel: string) => cmd.resolveSimulatorBacked({ tunnel })],
])('--tunnel reuses the remembered sandbox for %s only when it names the same tunnel', async (_, resolve) => {
  const onTunnel = { ...remembered, spec: { tunnel: 'corp-network' } };
  remember(onTunnel);
  const cmd = command();
  await expect(resolve(cmd, 'corp-network')).resolves.toEqual(onTunnel);
  await expect(resolve(cmd, 'staging-network')).resolves.toEqual(created);
  expect(cmd.create).toHaveBeenCalledTimes(1);
  expect(cmd.create).toHaveBeenCalledWith({
    wait: true,
    spec: { role: { permissions: [] }, tunnel: 'staging-network' },
  });
});

test.each([
  ['--id on a build', (cmd: TestCommand) => cmd.resolve({ tunnel: 'corp-network' }, remembered.id)],
  [
    '--id on a test',
    (cmd: TestCommand) => cmd.resolveSimulatorBacked({ tunnel: 'corp-network' }, remembered.id),
  ],
  [
    'LIM_XCODE_INSTANCE_URL',
    (cmd: TestCommand) => {
      jest.mocked(envInstanceTarget).mockReturnValue(remembered as never);
      return cmd.resolve({ tunnel: 'corp-network' });
    },
  ],
])('--tunnel cannot pick an existing sandbox through %s', async (_, resolve) => {
  const cmd = command();
  await expect(resolve(cmd)).rejects.toThrow(
    '--tunnel applies at instance creation and cannot be combined with --id or LIM_XCODE_INSTANCE_URL.',
  );
  expect(cmd.create).not.toHaveBeenCalled();
});
