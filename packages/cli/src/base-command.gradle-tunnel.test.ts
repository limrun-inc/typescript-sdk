import { BaseCommand } from './base-command';
import { loadLastGradleInstance, registerCreatedInstance } from './lib/config';

jest.mock('./lib/config', () => ({
  ...jest.requireActual('./lib/config'),
  loadLastGradleInstance: jest.fn(),
  registerCreatedInstance: jest.fn(),
}));
jest.mock('./lib/set-instance', () => ({ envInstanceTarget: () => undefined }));

const remembered = { id: 'gradle_euna_remembered', type: 'gradle' as const };
const created = { id: 'gradle_euna_created', type: 'gradle' as const };

class TestCommand extends BaseCommand {
  create = jest.fn().mockResolvedValue({ metadata: { id: created.id } });
  async run(): Promise<void> {}
  protected override info(): void {}
  protected override get client(): BaseCommand['client'] {
    return { gradleInstances: { create: this.create } } as unknown as BaseCommand['client'];
  }
  resolve(flags: Record<string, unknown>, id?: string) {
    this.setParsedFlags({ 'no-snapshot': true, ...flags });
    return this.resolveGradleTargetOrCreate(id);
  }
}

function command(): TestCommand {
  const cmd = new TestCommand([], {} as never);
  Object.assign(cmd, { getCommandParts: () => ['gradle', 'build'] });
  return cmd;
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(loadLastGradleInstance).mockReturnValue(remembered as never);
  jest.mocked(registerCreatedInstance).mockReturnValue(created as never);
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
  jest.mocked(loadLastGradleInstance).mockReturnValue(onTunnel as never);
  const cmd = command();
  await expect(cmd.resolve({ tunnel: 'corp-network' })).resolves.toEqual(onTunnel);
  await expect(cmd.resolve({ tunnel: 'staging-network' })).resolves.toEqual(created);
  expect(cmd.create).toHaveBeenCalledTimes(1);
});

test('--tunnel cannot pick an existing sandbox', async () => {
  const cmd = command();
  await expect(cmd.resolve({ tunnel: 'corp-network' }, remembered.id)).rejects.toThrow(
    '--tunnel applies at instance creation and cannot be combined with --id or LIM_GRADLE_INSTANCE_URL.',
  );
  expect(cmd.create).not.toHaveBeenCalled();
});
