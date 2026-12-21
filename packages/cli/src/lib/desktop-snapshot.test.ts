import type Limrun from '@limrun/api';
import { WindowsSnapshotUnavailableError } from '@limrun/api';
import type { DesktopSnapshotProgress } from '@limrun/api/resources/desktop-snapshot';
import {
  desktopSnapshotFromFlags,
  desktopSnapshotPermissions,
  restoreDesktopSnapshot,
  waitDesktopSnapshotSave,
  type SnapshotGuest,
} from './desktop-snapshot';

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

describe('waitDesktopSnapshotSave', () => {
  function client(reads: Array<{ save?: { phase: string }; state?: string } | 404>) {
    const get = jest.fn(async () => {
      const next = reads.shift()!;
      if (next === 404) throw Object.assign(new Error('not found'), { status: 404 });
      return { status: { state: next.state ?? 'terminating', snapshot: next.save && { save: next.save } } };
    });
    return {
      macosInstances: { get },
      windowsInstances: { get },
      chromeInstances: { get },
    } as unknown as Limrun;
  }

  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  async function wait(
    c: Limrun,
    platform: 'macos' | 'windows' | 'chrome' = 'macos',
  ): Promise<{ ok: boolean; lines: string[] }> {
    const lines: string[] = [];
    const waiting = waitDesktopSnapshotSave(platform, c, `${platform}_test`, (line) => lines.push(line));
    await jest.runAllTimersAsync();
    return { ok: await waiting, lines };
  }

  it("follows a Chrome instance's profile save", async () => {
    const c = client([{ save: { phase: 'uploading' } }, { save: { phase: 'published' } }]);
    const { ok, lines } = await wait(c, 'chrome');
    expect(ok).toBe(true);
    expect(lines).toEqual(['Browser profile: uploading', 'Browser profile: published']);
    expect(
      (c as unknown as { chromeInstances: { get: jest.Mock } }).chromeInstances.get,
    ).toHaveBeenCalledWith('chrome_test');
  });

  it('follows the save until it is published', async () => {
    const { ok, lines } = await wait(
      client([
        { save: { phase: 'archiving' } },
        { save: { phase: 'uploading' } },
        { save: { phase: 'published' } },
      ]),
    );
    expect(ok).toBe(true);
    expect(lines).toEqual([
      'Disk snapshot: archiving',
      'Disk snapshot: uploading',
      'Disk snapshot: published',
    ]);
  });

  it('follows a Windows instance through its own route', async () => {
    const c = client([{ save: { phase: 'published' } }]);
    expect((await wait(c, 'windows')).ok).toBe(true);
    expect(
      (c as unknown as { windowsInstances: { get: jest.Mock } }).windowsInstances.get,
    ).toHaveBeenCalledWith('windows_test');
  });

  it('reports a failed save', async () => {
    expect((await wait(client([{ save: { phase: 'failed' } }]))).ok).toBe(false);
  });

  it.each([[404 as const], [{ state: 'terminated' }]])(
    'treats an instance that is gone (%j) as a save that ended',
    async (gone) => {
      const { ok, lines } = await wait(client([{ save: { phase: 'uploading' } }, gone]));
      expect(ok).toBe(true);
      expect(lines).toEqual([
        'Disk snapshot: uploading',
        'The instance is gone; its save ended before its outcome could be read.',
      ]);
    },
  );
});
