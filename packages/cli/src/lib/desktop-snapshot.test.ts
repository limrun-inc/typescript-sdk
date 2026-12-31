import type Limrun from '@limrun/api';
import {
  SnapshotSaveGoneError,
  WindowsSnapshotUnavailableError,
  type SnapshotSaveFollowOptions,
  type SnapshotSaveFollowResult,
} from '@limrun/api';
import type { DesktopSnapshotProgress } from '@limrun/api/resources/desktop-snapshot';
import {
  deleteFollowingSave,
  desktopSnapshotFromFlags,
  desktopSnapshotPermissions,
  restoreDesktopSnapshot,
  type SnapshotGuest,
} from './desktop-snapshot';
import type { ScreenPlatform } from './desktop-platform';

// A valid key, 32 bytes in standard base64.
const key = Buffer.alloc(32, 7).toString('base64');

describe('desktopSnapshotPermissions', () => {
  it('reads the save key as a prefix and writes it, when it is also the restore key', () => {
    expect(desktopSnapshotPermissions({ key: 'my-mac' })).toEqual([
      'asset:name/my-mac*:read',
      'asset:name/my-mac:create',
      'asset:name/my-mac:upload',
      'asset:name/my-mac:update',
    ]);
  });

  it('reads only the restore keys when they are given', () => {
    expect(desktopSnapshotPermissions({ key: 'pr-51', restoreKeys: ['pr-51', 'main'] })).toEqual([
      'asset:name/pr-51*:read',
      'asset:name/main*:read',
      'asset:name/pr-51:create',
      'asset:name/pr-51:upload',
      'asset:name/pr-51:update',
    ]);
  });

  it('only reads when nothing is saved', () => {
    expect(desktopSnapshotPermissions({ restoreKeys: ['main'] })).toEqual(['asset:name/main*:read']);
  });
});

describe('desktopSnapshotFromFlags', () => {
  it('passes the save key, exclusions and encryption key on to the restore', () => {
    expect(
      desktopSnapshotFromFlags({
        'snapshot-key': 'my-pc',
        'snapshot-exclude-paths': '~\\**\\node_modules,C:\\work\\build',
        'snapshot-encryption-key': key,
      }),
    ).toEqual({
      key: 'my-pc',
      excludePaths: ['~\\**\\node_modules', 'C:\\work\\build'],
      encryptionKey: key,
    });
  });

  it('asks for no snapshot without a key', () => {
    expect(desktopSnapshotFromFlags({})).toBeUndefined();
  });

  it('ignores an encryption key, such as one from the environment, when no snapshot is asked for', () => {
    expect(desktopSnapshotFromFlags({ 'snapshot-encryption-key': 'not-a-key' })).toBeUndefined();
  });

  // The role names each key as an asset pattern, where * and ? match other assets' names.
  it('refuses a wildcard in a key, before the role could grant other assets', () => {
    expect(() => desktopSnapshotFromFlags({ 'snapshot-key': 'dev-*' })).toThrow(
      'Snapshot key "dev-*" must not contain * or ?',
    );
    expect(() => desktopSnapshotFromFlags({ 'snapshot-restore-keys': 'main,pr-?' })).toThrow(
      'Snapshot key "pr-?" must not contain * or ?',
    );
  });

  it('refuses a malformed encryption key for a snapshot', () => {
    expect(() =>
      desktopSnapshotFromFlags({ 'snapshot-key': 'my-pc', 'snapshot-encryption-key': 'a2V5' }),
    ).toThrow('--snapshot-encryption-key must be 32 bytes in standard base64');
  });
});

describe('restoreDesktopSnapshot', () => {
  function guest(events: DesktopSnapshotProgress[]) {
    return {
      restoreSnapshot: jest.fn(
        async ({ onProgress }: { onProgress?: (p: DesktopSnapshotProgress) => void }) => {
          for (const event of events) onProgress?.(event);
          return events[events.length - 1]!;
        },
      ),
    } satisfies SnapshotGuest;
  }

  it('reports each phase once and the download by tenths', async () => {
    const lines: string[] = [];
    const total = 1000;
    await restoreDesktopSnapshot(
      'macos',
      guest([
        { phase: 'resolving' },
        { phase: 'downloading', key: 'my-mac', totalBytes: total, doneBytes: 0 },
        { phase: 'downloading', key: 'my-mac', totalBytes: total, doneBytes: 50 },
        { phase: 'downloading', key: 'my-mac', totalBytes: total, doneBytes: 500 },
        { phase: 'extracting' },
        { phase: 'extracting' },
        { phase: 'restored', key: 'my-mac' },
      ]),
      { key: 'my-mac' },
      (line) => lines.push(line),
    );
    expect(lines).toEqual([
      'Disk snapshot: resolving...',
      'Disk snapshot: downloading my-mac 0B of 1.0KB',
      'Disk snapshot: downloading my-mac 500B of 1.0KB',
      'Disk snapshot: extracting...',
      expect.stringMatching(/^Disk snapshot: restored my-mac in \d+s\.$/),
    ]);
  });

  it('keeps the disk of a guest that already restored, without progress lines', async () => {
    const lines: string[] = [];
    const result = await restoreDesktopSnapshot(
      'macos',
      guest([{ phase: 'restored', key: 'my-mac', matchKind: 'exact_hit' }]),
      { key: 'my-mac' },
      (line) => lines.push(line),
    );
    expect(result.phase).toBe('restored');
    expect(lines).toEqual([
      'Disk snapshot: this instance already restored my-mac; its disk is kept as it is.',
    ]);
  });

  it.each([
    ['this restore', [{ phase: 'extracting' }]],
    ['an earlier restore', []],
  ])('warns about files that %s could not put back', async (_, before) => {
    const warnings: string[] = [];
    const message = 'the snapshot is restored, but 1 file or folder could not be written: /Library/a';
    await restoreDesktopSnapshot(
      'macos',
      guest([...before, { phase: 'restored', key: 'my-mac', message }]),
      { key: 'my-mac' },
      () => {},
      (line) => warnings.push(line),
    );
    expect(warnings).toEqual([`Disk snapshot: ${message}.`]);
  });

  it('reports how an earlier restore ended', async () => {
    const lines: string[] = [];
    await restoreDesktopSnapshot(
      'macos',
      guest([{ phase: 'failed', reason: 'checksum' }]),
      { key: 'my-mac' },
      (line) => lines.push(line),
    );
    expect(lines).toEqual([
      'Disk snapshot: this instance already ran its restore, which ended failed: the downloaded snapshot did not match its checksum. Nothing more is restored.',
    ]);
  });

  it('does not take a guest being deleted for an earlier restore', async () => {
    const lines: string[] = [];
    await restoreDesktopSnapshot(
      'macos',
      guest([{ phase: 'skipped', reason: 'not_eligible', message: 'the instance is being deleted' }]),
      { key: 'my-mac' },
      (line) => lines.push(line),
    );
    expect(lines).toEqual([
      'Disk snapshot: nothing restored: the instance is being deleted. The instance starts without it.',
    ]);
  });

  it('explains why nothing was restored', async () => {
    const lines: string[] = [];
    const result = await restoreDesktopSnapshot(
      'macos',
      guest([{ phase: 'resolving' }, { phase: 'skipped', reason: 'no_match' }]),
      { restoreKeys: ['main'] },
      (line) => lines.push(line),
    );
    expect(result.phase).toBe('skipped');
    expect(lines).toEqual([
      'Disk snapshot: resolving...',
      'Disk snapshot: nothing restored: no snapshot matches the restore keys. The instance starts without it.',
    ]);
  });
  it('names the Windows image a snapshot did not match and sends the encryption key', async () => {
    const lines: string[] = [];
    const windows = guest([{ phase: 'resolving' }, { phase: 'skipped', reason: 'compat_mismatch' }]);
    await restoreDesktopSnapshot(
      'windows',
      windows,
      { key: 'my-pc', excludePaths: ['C:\\work\\build'], encryptionKey: 'a2V5' },
      (line) => lines.push(line),
    );
    expect(windows.restoreSnapshot).toHaveBeenCalledWith(
      expect.objectContaining({ key: 'my-pc', excludePaths: ['C:\\work\\build'], encryptionKey: 'a2V5' }),
    );
    expect(lines).toEqual([
      'Disk snapshot: resolving...',
      'Disk snapshot: nothing restored: the snapshot was saved on another Windows build or image lineage. The instance starts without it.',
    ]);
  });
});

describe('restoreDesktopSnapshot after an error', () => {
  it('warns about an instance that takes no snapshot requests, and the create goes on', async () => {
    const lines: string[] = [];
    const warnings: string[] = [];
    const plain: SnapshotGuest = {
      restoreSnapshot: jest.fn().mockRejectedValue(new WindowsSnapshotUnavailableError()),
    };
    const result = await restoreDesktopSnapshot(
      'windows',
      plain,
      { key: 'my-pc' },
      (line) => lines.push(line),
      (line) => warnings.push(line),
    );
    expect(result.phase).toBe('failed');
    expect(lines).toEqual([]);
    expect(warnings).toEqual([
      'Disk snapshot: This Windows instance takes no disk snapshot requests: its image keeps no snapshots, or the instance is gone. Nothing is restored.',
    ]);
  });

  it('throws a refusal with a status, which may come with a restore still running', async () => {
    const conflict: SnapshotGuest = {
      restoreSnapshot: jest
        .fn()
        .mockRejectedValue(
          Object.assign(new Error('Disk snapshot request failed: 409 another key'), { status: 409 }),
        ),
    };
    await expect(restoreDesktopSnapshot('macos', conflict, { key: 'my-mac' }, () => {})).rejects.toThrow(
      '409',
    );
  });

  it('throws an error that may leave a restore running', async () => {
    const timedOut: SnapshotGuest = {
      restoreSnapshot: jest
        .fn()
        .mockRejectedValue(new Error('Timed out after 2100s waiting for the restore')),
    };
    await expect(restoreDesktopSnapshot('windows', timedOut, { key: 'my-pc' }, () => {})).rejects.toThrow(
      'Timed out after 2100s',
    );
  });
});

describe('deleteFollowingSave', () => {
  type State = { save?: { phase: string; message?: string } };
  type Follow = (options: SnapshotSaveFollowOptions) => Promise<SnapshotSaveFollowResult>;

  /** Streams states once the instance is deleted, as the server does, then ends as `gone` says. */
  function streaming(states: State[], gone: boolean): Follow {
    return async ({ onOpen, onUpdate }) => {
      onOpen?.();
      onUpdate?.({});
      await deleted;
      for (const state of states) onUpdate?.(state);
      return { snapshot: states[states.length - 1] ?? {}, gone };
    };
  }

  const unknown = 'The instance is gone, and the outcome of its browser profile save could not be read.';

  let deleted: Promise<void>;
  let markDeleted: () => void;
  beforeEach(() => {
    deleted = new Promise((resolve) => (markDeleted = resolve));
  });

  async function run(follow: Follow, { platform = 'chrome' as ScreenPlatform | 'ios', existed = true } = {}) {
    const lines: string[] = [];
    const followSnapshot = jest.fn((_id: string, options: SnapshotSaveFollowOptions) => follow(options));
    const client = { [`${platform}Instances`]: { followSnapshot } } as unknown as Limrun;
    const remove = async () => {
      lines.push('(deleted)');
      markDeleted();
      return existed;
    };
    const error = await deleteFollowingSave(platform, client, 'id_1', remove, (line) =>
      lines.push(line),
    ).then(
      () => undefined,
      (err: Error) => err.message,
    );
    expect(followSnapshot).toHaveBeenCalledWith('id_1', expect.anything());
    return { error, lines };
  }

  it.each([
    ['chrome', 'Browser profile'],
    ['windows', 'Disk snapshot'],
    ['macos', 'Disk snapshot'],
  ] as const)('reports each step of the save on %s, through its own resource', async (platform, title) => {
    const states = [{ save: { phase: 'uploading' } }, { save: { phase: 'published' } }];
    expect(await run(streaming(states, false), { platform })).toEqual({
      error: undefined,
      lines: ['(deleted)', `${title}: uploading`, `${title}: published`],
    });
  });

  it('reports an iOS save, which ends as saved, without the phases that precede it', async () => {
    const states = ['idle', 'requested', 'saved'].map((phase) => ({ save: { phase } }));
    expect(await run(streaming(states, false), { platform: 'ios' })).toEqual({
      error: undefined,
      lines: ['(deleted)', 'Simulator snapshot: requested', 'Simulator snapshot: saved'],
    });
  });

  it('succeeds when an iOS instance had nothing to save', async () => {
    const { error, lines } = await run(streaming([{ save: { phase: 'disabled' } }], true), {
      platform: 'ios',
    });
    expect(error).toBeUndefined();
    expect(lines).toEqual(['(deleted)', 'The instance reported no simulator snapshot save.']);
  });

  it('fails when an iOS instance was to save and left without reporting it', async () => {
    const { error } = await run(streaming([{ save: { phase: 'idle' } }], true), { platform: 'ios' });
    expect(error).toBe(
      'The instance is gone, and the outcome of its simulator snapshot save could not be read.',
    );
  });

  it('deletes only once the stream is open', async () => {
    const order: string[] = [];
    const { lines } = await run(async (options) => {
      await new Promise((resolve) => setTimeout(resolve, 20));
      order.push('open');
      options.onOpen?.();
      await deleted;
      order.push('deleted');
      return { snapshot: { save: { phase: 'published' } }, gone: false };
    });
    expect(order).toEqual(['open', 'deleted']);
    expect(lines).toEqual(['(deleted)']);
  });

  it('fails on a failed save, and says why', async () => {
    const { error, lines } = await run(
      streaming([{ save: { phase: 'failed', message: 'no route' } }], false),
    );
    expect(error).toBe('The browser profile was not published.');
    expect(lines).toContain('Browser profile: failed: no route');
  });

  it('fails when the instance left before its save ended', async () => {
    const { error } = await run(streaming([{ save: { phase: 'quiescing' } }], true));
    expect(error).toBe(unknown);
  });

  it('succeeds when the instance had nothing to save', async () => {
    const { error, lines } = await run(streaming([], true));
    expect(error).toBeUndefined();
    expect(lines).toEqual(['(deleted)', 'The instance reported no browser profile save.']);
  });

  it('fails on a stream that answered 404, unless the delete did too', async () => {
    const follow = async () => Promise.reject(new SnapshotSaveGoneError('id_1'));
    expect((await run(follow, { existed: true })).error).toBe(unknown);
    expect((await run(follow, { existed: false })).error).toBeUndefined();
  });

  it('ends the stream when the delete fails', async () => {
    let signal: AbortSignal | undefined;
    const client = {
      chromeInstances: {
        followSnapshot: (_id: string, options: SnapshotSaveFollowOptions) => {
          signal = options.signal;
          options.onOpen?.();
          return new Promise(() => {});
        },
      },
    } as unknown as Limrun;
    const refused = () => Promise.reject(new Error('forbidden'));
    await expect(deleteFollowingSave('chrome', client, 'id_1', refused, () => {})).rejects.toThrow(
      'forbidden',
    );
    expect(signal?.aborted).toBe(true);
  });
});
