import { BaseCommand } from './base-command';
import { loadLastXcodeInstance, registerCreatedInstance } from './lib/config';

jest.mock('./lib/config', () => ({
  ...jest.requireActual('./lib/config'),
  loadLastXcodeInstance: jest.fn(),
  registerCreatedInstance: jest.fn(),
}));
jest.mock('./lib/set-instance', () => ({ envInstanceTarget: () => undefined }));

const remembered = { id: 'xcode_euna_remembered', type: 'xcode' as const };
const created = { id: 'xcode_euna_created', type: 'xcode' as const };

class TestCommand extends BaseCommand {
  create = jest.fn().mockResolvedValue({ metadata: { id: created.id } });
  async run(): Promise<void> {}
  protected override info(): void {}
  protected override get client(): BaseCommand['client'] {
    return { xcodeInstances: { create: this.create } } as unknown as BaseCommand['client'];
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

test('--tunnel reuses the remembered sandbox that names the same tunnel', async () => {
  const onTunnel = { ...remembered, spec: { tunnel: 'corp-network' } };
  remember(onTunnel);
  const cmd = command();
  await expect(cmd.resolve({ tunnel: 'corp-network' })).resolves.toEqual(onTunnel);
  await expect(cmd.resolve({ tunnel: 'staging-network' })).resolves.toEqual(created);
  expect(cmd.create).toHaveBeenCalledTimes(1);
});

test.each([
  ['a build', (cmd: TestCommand) => cmd.resolve({ tunnel: 'corp-network' }, remembered.id)],
  ['a test', (cmd: TestCommand) => cmd.resolveSimulatorBacked({ tunnel: 'corp-network' }, remembered.id)],
])('--tunnel cannot pick an existing sandbox for %s', async (_, resolve) => {
  const cmd = command();
  await expect(resolve(cmd)).rejects.toThrow(
    '--tunnel applies at instance creation and cannot be combined with --id or LIM_XCODE_INSTANCE_URL.',
  );
  expect(cmd.create).not.toHaveBeenCalled();
});
