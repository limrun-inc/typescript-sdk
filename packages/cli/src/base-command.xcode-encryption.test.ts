import { XcodeSnapshotRequestUnavailableError } from '@limrun/api';
import { BaseCommand } from './base-command';
import XcodeBuild from './commands/xcode/build';
import XcodeCreate from './commands/xcode/create';
import XcodeSync from './commands/xcode/sync';
import IosCreate from './commands/ios/create';
import { loadLastXcodeInstance, registerCreatedInstance } from './lib/config';

jest.mock('./lib/config', () => ({
  ...jest.requireActual('./lib/config'),
  loadLastXcodeInstance: jest.fn(),
  registerCreatedInstance: jest.fn(),
}));
jest.mock('./lib/set-instance', () => ({ envInstanceTarget: () => undefined }));
jest.mock('./lib/snapshot-project', () => ({
  ...jest.requireActual('./lib/snapshot-project'),
  projectSnapshotConfig: (flags: Record<string, unknown>) => {
    const { parseSnapshotConfig } = jest.requireActual('./lib/cache');
    return parseSnapshotConfig(flags) ?? (flags['no-snapshot'] ? undefined : { key: 'github.com/acme/app' });
  },
}));

const target = { id: 'xcode_euna_test', type: 'xcode' as const };
const instance = { metadata: { id: target.id }, status: { apiUrl: 'https://x', token: 't' } };
const encryptionKey = Buffer.alloc(32, 7).toString('base64');
const restored = {
  restore: { phase: 'restored', matchedKey: 'github.com/acme/app' },
  save: { phase: 'idle' },
};

class TestCommand extends BaseCommand {
  create = jest.fn().mockResolvedValue(instance);
  get = jest.fn().mockResolvedValue(instance);
  remove = jest.fn().mockResolvedValue(undefined);
  follow = jest.fn().mockResolvedValue({ cache: restored });
  restoreSnapshot = jest.fn().mockResolvedValue(restored);
  getCache = jest.fn();
  lines: string[] = [];
  override warn = jest.fn();
  async run(): Promise<void> {}
  protected override info(line: string): void {
    this.lines.push(line);
  }
  protected override get client(): BaseCommand['client'] {
    return {
      xcodeInstances: {
        create: this.create,
        get: this.get,
        delete: this.remove,
        followCache: this.follow,
        getCache: this.getCache,
        bindCacheKey: jest.fn(),
        createClient: jest.fn().mockResolvedValue({ restoreSnapshot: this.restoreSnapshot }),
      },
    } as unknown as BaseCommand['client'];
  }
  configure(flags: Record<string, unknown>) {
    this.setParsedFlags(flags);
    this.snapshotProjectPath = '/repo';
  }
  resolve() {
    return this.resolveXcodeTargetOrCreate(undefined);
  }
  apply() {
    return this.applyBuildCacheToTarget(target, undefined);
  }
  send(owned: boolean) {
    return this.sendXcodeSnapshotKey(instance as never, encryptionKey, undefined, owned);
  }
}

/** A command as if `lim xcode build` ran with these words, and these parsed flags. */
function command(argv: string[], flags: Record<string, unknown>) {
  const cmd = new TestCommand(argv, {} as never);
  Object.assign(cmd, { getCommandParts: () => ['xcode', 'build'] });
  cmd.configure(flags);
  return cmd;
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(loadLastXcodeInstance).mockReturnValue(null);
  // A created sandbox is the last one, as the CLI's config records it.
  jest.mocked(registerCreatedInstance).mockImplementation(() => {
    jest.mocked(loadLastXcodeInstance).mockReturnValue(target);
    return target;
  });
});

test('a new sandbox keeps its snapshot keys on the spec and gets the key from the client', async () => {
  const cmd = command(['--snapshot-encryption-key', encryptionKey], {
    'snapshot-encryption-key': encryptionKey,
  });
  await expect(cmd.resolve()).resolves.toEqual(target);
  expect(cmd.create).toHaveBeenCalledWith(
    expect.objectContaining({ spec: expect.objectContaining({ cache: { key: 'github.com/acme/app' } }) }),
  );
  expect(JSON.stringify(cmd.create.mock.calls)).not.toContain(encryptionKey);
  expect(cmd.restoreSnapshot).toHaveBeenCalledWith(expect.objectContaining({ encryptionKey }));
  expect(cmd.follow).not.toHaveBeenCalled();
});

// lim run binds the flag to LIM_SNAPSHOT_ENCRYPTION_KEY for Gradle, which must not reach Xcode.
test('a key that was not typed is not sent', async () => {
  const cmd = command([], { 'snapshot-encryption-key': encryptionKey });
  await cmd.resolve();
  expect(cmd.restoreSnapshot).not.toHaveBeenCalled();
  expect(cmd.follow).toHaveBeenCalled();
});

test.each([
  [{ 'snapshot-encryption-key': 'short' }, 'must be 32 bytes'],
  [{ 'snapshot-encryption-key': encryptionKey, 'no-snapshot': true }, 'needs a disk snapshot'],
])('%j is refused before a sandbox is created', async (flags, message) => {
  const cmd = command(['--snapshot-encryption-key', String(flags['snapshot-encryption-key'])], flags);
  await expect(cmd.resolve()).rejects.toThrow(message);
  expect(cmd.create).not.toHaveBeenCalled();
});

test('a sandbox whose image cannot take the key is deleted, so it never saves unencrypted', async () => {
  const cmd = command(['--snapshot-encryption-key', encryptionKey], {
    'snapshot-encryption-key': encryptionKey,
  });
  cmd.restoreSnapshot.mockRejectedValue(new XcodeSnapshotRequestUnavailableError());
  await expect(cmd.resolve()).rejects.toThrow('predates encrypted disk snapshots');
  expect(cmd.remove).toHaveBeenCalledWith(target.id);
});

// When nothing matched at create, the sandbox restores nothing and only director knows why.
test("a sandbox with nothing to restore reports director's reason", async () => {
  const cmd = command(['--snapshot-encryption-key', encryptionKey], {
    'snapshot-encryption-key': encryptionKey,
  });
  cmd.restoreSnapshot.mockResolvedValue({ restore: { phase: 'disabled' }, save: { phase: 'idle' } });
  cmd.getCache.mockResolvedValue({
    restore: { phase: 'skipped', reason: 'no_match' },
    save: { phase: 'idle' },
  });
  await cmd.resolve();
  expect(cmd.lines).toContain(
    'No disk snapshot restored — no archive matched the restore keys. Continuing with a cold workspace.',
  );
});

// lim run reuses a sandbox by its project's labels, so it owns one it did not create too.
test.each([
  [true, 1],
  [false, 0],
])('an owned sandbox that cannot take the key is deleted: %s', async (owned, deletes) => {
  const cmd = command([], {});
  cmd.restoreSnapshot.mockRejectedValue(new XcodeSnapshotRequestUnavailableError());
  await expect(cmd.send(owned)).rejects.toThrow('predates encrypted disk snapshots');
  expect(cmd.remove).toHaveBeenCalledTimes(deletes);
});

test('a reused sandbox that refuses the key for another reason is kept', async () => {
  const cmd = command([], {});
  cmd.restoreSnapshot.mockRejectedValue(new Error('connection reset'));
  await expect(cmd.send(true)).rejects.toThrow('connection reset');
  expect(cmd.remove).not.toHaveBeenCalled();
});

test('a wrong key warns that the sandbox saves nothing', async () => {
  const cmd = command(['--snapshot-encryption-key', encryptionKey], {
    'snapshot-encryption-key': encryptionKey,
  });
  cmd.restoreSnapshot.mockResolvedValue({
    restore: { phase: 'failed', reason: 'key_mismatch' },
    save: { phase: 'idle' },
  });
  await cmd.resolve();
  expect(cmd.warn).toHaveBeenCalledWith(expect.stringContaining('saves no disk snapshot'));
  expect(cmd.remove).not.toHaveBeenCalled();
});

// A daemon that restarted lost the key, so a command that names an existing sandbox sends it again.
test('an existing sandbox gets the key too', async () => {
  const cmd = command(['--snapshot-encryption-key', encryptionKey], {
    'snapshot-encryption-key': encryptionKey,
  });
  await cmd.apply();
  expect(cmd.get).toHaveBeenCalledWith(target.id);
  expect(cmd.restoreSnapshot).toHaveBeenCalledWith(expect.objectContaining({ encryptionKey }));
  expect(cmd.create).not.toHaveBeenCalled();
});

test('the Xcode key flags read no environment variable', () => {
  for (const flag of [
    XcodeBuild.flags['snapshot-encryption-key'],
    XcodeCreate.flags['snapshot-encryption-key'],
    XcodeSync.flags['snapshot-encryption-key'],
    IosCreate.flags['xcode-snapshot-encryption-key'],
  ]) {
    expect(flag).toBeDefined();
    expect((flag as { env?: string }).env).toBeUndefined();
  }
});
