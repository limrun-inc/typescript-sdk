import { GradleSnapshotGoneError } from '@limrun/api';
import { BaseCommand } from './base-command';
import GradleBuild from './commands/gradle/build';
import GradleSync from './commands/gradle/sync';
import { loadLastGradleInstance, registerCreatedInstance } from './lib/config';
import { projectSnapshotKey } from './lib/snapshot-project';

jest.mock('./lib/config', () => ({
  ...jest.requireActual('./lib/config'),
  loadLastGradleInstance: jest.fn(),
  registerCreatedInstance: jest.fn(),
}));
jest.mock('./lib/set-instance', () => ({ envInstanceTarget: () => undefined }));
jest.mock('./lib/snapshot-project', () => ({
  ...jest.requireActual('./lib/snapshot-project'),
  projectSnapshotConfig: (flags: Record<string, unknown>, dir: string) => {
    const { parseSnapshotConfig } = jest.requireActual('./lib/cache');
    return (
      parseSnapshotConfig(flags) ?? (flags['no-snapshot'] ? undefined : { key: projectSnapshotKey(dir) })
    );
  },
  projectSnapshotKey: jest.fn(() => 'github.com/acme/monorepo/apps/android'),
}));

const target = { id: 'gradle_euna_test', type: 'gradle' as const };
const instance = { metadata: { id: target.id } };
const load = jest.mocked(loadLastGradleInstance);
const register = jest.mocked(registerCreatedInstance);

// The Gradle commands share Xcode's snapshot helpers through a kind, so these mirror the Xcode
// cases in base-command.snapshots.test.ts against the Gradle API.
class TestCommand extends BaseCommand {
  create = jest.fn().mockResolvedValue(instance);
  follow = jest.fn().mockResolvedValue({
    snapshot: { restore: { phase: 'skipped', reason: 'no_match' }, save: { phase: 'idle' } },
    gone: false,
  });
  bind = jest.fn();
  getSnapshot = jest.fn().mockResolvedValue({ restore: { phase: 'disabled' }, save: { phase: 'disabled' } });
  xcodeFollow = jest.fn();
  override warn = jest.fn();
  async run(): Promise<void> {}
  protected override info(): void {}
  protected override get client(): BaseCommand['client'] {
    return {
      gradleInstances: {
        create: this.create,
        followSnapshot: this.follow,
        bindSnapshotKey: this.bind,
        getSnapshot: this.getSnapshot,
      },
      xcodeInstances: { followCache: this.xcodeFollow },
    } as unknown as BaseCommand['client'];
  }
  configure(flags: Record<string, unknown>, dir: string) {
    this.setParsedFlags(flags);
    this.snapshotProjectPath = dir;
  }
  resolve(id?: string) {
    return this.resolveGradleTargetOrCreate(id);
  }
  apply(config?: { key?: string; restoreKeys?: string[]; ttlSeconds?: number }) {
    return this.applyBuildCacheToTarget(target, config, 'gradle');
  }
  snapshotTip() {
    return this.buildSnapshotTip(target.id, 'gradle');
  }
  restore() {
    return this.awaitCacheRestore(target.id, 'gradle');
  }
}

beforeEach(() => {
  jest.clearAllMocks();
  load.mockReturnValue(null);
  register.mockImplementation(() => target);
});

test('opting out skips Git discovery and the restore wait', async () => {
  const cmd = new TestCommand([], {} as never);
  Object.assign(cmd, { getCommandParts: () => ['gradle', 'build'] });
  cmd.configure({ 'no-snapshot': true }, '/repo/apps/android');
  await expect(cmd.resolve()).resolves.toEqual(target);
  expect(cmd.create).toHaveBeenCalledWith({ wait: true, spec: { role: { permissions: [] } } });
  expect(projectSnapshotKey).not.toHaveBeenCalled();
  expect(cmd.follow).not.toHaveBeenCalled();
});

test.each([
  [{}, 'github.com/acme/monorepo/apps/android'],
  [{ 'snapshot-key': 'custom' }, 'custom'],
])('auto-creation sends the snapshot key and waits for restore: %j', async (flags, key) => {
  const cmd = new TestCommand([], {} as never);
  Object.assign(cmd, { getCommandParts: () => ['gradle', 'build'] });
  cmd.configure(flags, '/repo/apps/android');
  await expect(cmd.resolve()).resolves.toEqual(target);
  expect(cmd.create).toHaveBeenCalledWith({
    wait: true,
    spec: { role: { permissions: [] }, snapshot: { key } },
  });
  expect(cmd.follow).toHaveBeenCalledWith(target.id, expect.objectContaining({ side: 'restore' }));
  expect(cmd.xcodeFollow).not.toHaveBeenCalled();
  expect(cmd.create.mock.invocationCallOrder[0]).toBeLessThan(cmd.follow.mock.invocationCallOrder[0]!);
});

test('existing instances are not rebound without a key, and an explicit key binds once', async () => {
  load.mockReturnValue(target);
  const cmd = new TestCommand([], {} as never);
  cmd.configure({}, '/repo');
  await expect(cmd.resolve()).resolves.toEqual(target);
  await cmd.apply(undefined);
  expect(cmd.create).not.toHaveBeenCalled();
  expect(cmd.bind).not.toHaveBeenCalled();
  await cmd.apply({ key: 'explicit' });
  expect(cmd.bind).toHaveBeenCalledWith(target.id, 'explicit', undefined);
});

test('TTL on an existing sandbox updates its configured save key', async () => {
  const cmd = new TestCommand([], {} as never);
  cmd.getSnapshot.mockResolvedValue({ config: { key: 'existing' } });
  await cmd.apply({ ttlSeconds: 3600 });
  expect(cmd.bind).toHaveBeenCalledWith(target.id, 'existing', {
    body: { key: 'existing', ttlSeconds: 3600 },
  });
});

test('TTL on an existing sandbox without a save key binds nothing', async () => {
  const cmd = new TestCommand([], {} as never);
  cmd.configure({ 'snapshot-ttl': '1h' }, '/repo/apps/android');
  await cmd.apply({ ttlSeconds: 3600 });
  expect(cmd.getSnapshot).toHaveBeenCalledWith(target.id);
  expect(projectSnapshotKey).not.toHaveBeenCalled();
  expect(cmd.bind).not.toHaveBeenCalled();
  expect(cmd.warn).toHaveBeenCalledWith(expect.stringContaining('--snapshot-ttl has no effect'));
});

test('build outcomes suggest a key for a sandbox without a snapshot', async () => {
  const cmd = new TestCommand([], {} as never);
  expect(await cmd.snapshotTip()).toContain('--snapshot-key <project-key>');
  expect(cmd.getSnapshot).toHaveBeenCalledWith(target.id, { timeout: 2000, maxRetries: 0 });
  cmd.getSnapshot.mockResolvedValue({ config: { key: 'github.com/acme/app' } });
  expect(await cmd.snapshotTip()).toBe('');
});

test('an instance collected before its restore started is an error, not a cold build', async () => {
  const cmd = new TestCommand([], {} as never);
  cmd.follow.mockRejectedValue(new GradleSnapshotGoneError(target.id));
  await expect(cmd.restore()).rejects.toThrow('collected before its disk snapshot restore started');
});

test.each([GradleBuild, GradleSync])(
  '%s derives a snapshot key from the project it syncs',
  async (Command) => {
    const cmd = new Command([], {} as never);
    const stop = new Error('stop before remote work');
    let config: unknown = 'unset';
    const resolve = jest.fn(async () => {
      config = (cmd as unknown as { cacheConfigFromFlags(kind: string): unknown }).cacheConfigFromFlags(
        'gradle',
      );
      throw stop;
    });
    Object.assign(cmd, {
      parse: async () => ({ args: { path: '/different-repo/apps/android' }, flags: {} }),
      withAuth: async (fn: () => Promise<void>) => fn(),
      resolveGradleTargetOrCreate: resolve,
      info: jest.fn(),
    });
    await expect(cmd.run()).rejects.toThrow(stop);
    expect(config).toEqual({ key: 'github.com/acme/monorepo/apps/android' });
    expect(projectSnapshotKey).toHaveBeenCalledWith('/different-repo/apps/android');
  },
);

const encryptionKey = Buffer.alloc(32, 7).toString('base64');
const derivedPermissions = [
  'asset:name/shared/github.com/acme/monorepo/apps/android*:read',
  'asset:name/shared/github.com/acme/monorepo/apps/android:create',
  'asset:name/shared/github.com/acme/monorepo/apps/android:upload',
  'asset:name/shared/github.com/acme/monorepo/apps/android:update',
];

// With --snapshot-encryption-key the names and the key go to the running instance instead of its
// spec, so these also stand in for the live role and the build daemon.
class EncryptedCommand extends TestCommand {
  permissions: string[] = [];
  update = jest.fn(async (_id: string, params: { spec: { role: { permissions: string[] } } }) => {
    this.permissions = params.spec.role.permissions;
  });
  restoreSnapshot = jest
    .fn()
    .mockResolvedValue({ restore: { phase: 'skipped', reason: 'no_match' }, save: { phase: 'idle' } });
  get = jest.fn(() => {
    const live = {
      metadata: { id: target.id },
      spec: { role: { permissions: this.permissions } },
      status: { state: 'ready', apiUrl: 'https://daemon.example', token: 'gradle-token' },
    };
    return Object.assign(Promise.resolve(live), {
      withResponse: async () => ({ data: live, response: { headers: new Headers({ etag: '"1"' }) } }),
    });
  });
  protected override get client(): BaseCommand['client'] {
    return {
      gradleInstances: {
        create: this.create,
        get: this.get,
        update: this.update,
        createClient: async () => ({ restoreSnapshot: this.restoreSnapshot }),
        followSnapshot: this.follow,
        bindSnapshotKey: this.bind,
      },
    } as unknown as BaseCommand['client'];
  }
  applyToTarget(flags: Record<string, unknown>) {
    return this.applyGradleSnapshotToTarget(
      target,
      { restoreSnapshot: this.restoreSnapshot } as never,
      flags,
    );
  }
}

test('an encryption key keeps the names off the spec and sends them with the key to the instance', async () => {
  const cmd = new EncryptedCommand([], {} as never);
  Object.assign(cmd, { getCommandParts: () => ['gradle', 'build'] });
  cmd.create.mockImplementation(async (params: { spec: { role: { permissions: string[] } } }) => {
    cmd.permissions = params.spec.role.permissions;
    return instance;
  });
  cmd.configure({ 'snapshot-encryption-key': encryptionKey }, '/repo/apps/android');
  await expect(cmd.resolve()).resolves.toEqual(target);
  expect(cmd.create).toHaveBeenCalledWith({
    wait: true,
    spec: { role: { permissions: derivedPermissions } },
  });
  expect(cmd.update).not.toHaveBeenCalled();
  // These names never reach the spec, so the restore is read from the
  // instance itself.
  expect(cmd.restoreSnapshot).toHaveBeenCalledWith({
    key: 'github.com/acme/monorepo/apps/android',
    encryptionKey,
    onUpdate: expect.any(Function),
  });
  expect(cmd.follow).not.toHaveBeenCalled();
  // This run created the instance and already sent the request.
  await cmd.applyToTarget({ 'snapshot-encryption-key': encryptionKey });
  expect(cmd.restoreSnapshot).toHaveBeenCalledTimes(1);
});

test('an existing instance gets the snapshot permissions, then the request, and binds no key', async () => {
  load.mockReturnValue(target);
  const cmd = new EncryptedCommand([], {} as never);
  const flags = { 'snapshot-key': 'myapp-main', 'snapshot-encryption-key': encryptionKey };
  cmd.configure(flags, '/repo/apps/android');
  await expect(cmd.resolve()).resolves.toEqual(target);
  await cmd.applyToTarget(flags);
  expect(cmd.create).not.toHaveBeenCalled();
  expect(cmd.bind).not.toHaveBeenCalled();
  expect(cmd.update).toHaveBeenCalledWith(target.id, {
    ifMatch: '"1"',
    spec: {
      role: {
        permissions: [
          'asset:name/shared/myapp-main*:read',
          'asset:name/shared/myapp-main:create',
          'asset:name/shared/myapp-main:upload',
          'asset:name/shared/myapp-main:update',
        ],
      },
    },
  });
  expect(cmd.restoreSnapshot).toHaveBeenCalledWith({
    key: 'myapp-main',
    encryptionKey,
    onUpdate: expect.any(Function),
  });
  expect(cmd.update.mock.invocationCallOrder[0]).toBeLessThan(
    cmd.restoreSnapshot.mock.invocationCallOrder[0]!,
  );
});

test('a malformed encryption key is refused before an instance is created', async () => {
  const cmd = new EncryptedCommand([], {} as never);
  Object.assign(cmd, { getCommandParts: () => ['gradle', 'build'] });
  cmd.configure({ 'snapshot-encryption-key': Buffer.alloc(16).toString('base64') }, '/repo/apps/android');
  await expect(cmd.resolve()).rejects.toThrow(
    '--snapshot-encryption-key must be 32 bytes in standard base64',
  );
  expect(cmd.create).not.toHaveBeenCalled();
});

test("an instance that already holds other names refuses in the daemon's words", async () => {
  load.mockReturnValue(target);
  const cmd = new EncryptedCommand([], {} as never);
  const flags = { 'snapshot-key': 'other', 'snapshot-encryption-key': encryptionKey };
  cmd.configure(flags, '/repo/apps/android');
  cmd.restoreSnapshot.mockRejectedValue(
    Object.assign(new Error('Disk snapshot request failed: 409'), {
      status: 409,
      body: 'the instance already restores and saves other snapshot keys\n',
    }),
  );
  await expect(cmd.applyToTarget(flags)).rejects.toThrow(
    'Disk snapshot: the instance already restores and saves other snapshot keys',
  );
  expect(cmd.follow).not.toHaveBeenCalled();
});
