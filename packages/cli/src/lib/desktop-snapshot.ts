import type Limrun from '@limrun/api';
import {
  MacosSnapshotEncryptionUnsupportedError,
  SnapshotSaveGoneError,
  SnapshotSaveTimeoutError,
  WindowsSnapshotUnavailableError,
} from '@limrun/api';
import type { DesktopSnapshotProgress, DesktopSnapshotRequest } from '@limrun/api/resources/desktop-snapshot';
import { formatBytes } from './bytes';
import { checkSnapshotEncryptionKey, parseSnapshotConfig, splitList } from './cache';
import { type DesktopPlatform, type ScreenPlatform } from './desktop-platform';

/** What a desktop snapshot needs from the create flags: where it saves, and what it restores. */
export interface DesktopSnapshotFlags {
  key?: string;
  restoreKeys?: string[];
  excludePaths?: string[];
  encryptionKey?: string;
}

/** The snapshot flags of lim macos create and lim windows create, from desktopSnapshotFlags. */
export interface DesktopSnapshotFlagValues {
  'snapshot-key'?: string | undefined;
  'snapshot-restore-keys'?: string | undefined;
  'snapshot-exclude-paths'?: string | undefined;
  'snapshot-encryption-key'?: string | undefined;
}

/** The snapshot a create asks for, or undefined for none. */
export function desktopSnapshotFromFlags(flags: DesktopSnapshotFlagValues): DesktopSnapshotFlags | undefined {
  const parsed = parseSnapshotConfig({
    'snapshot-key': flags['snapshot-key'],
    'snapshot-restore-keys': flags['snapshot-restore-keys'],
  });
  // Without a snapshot the key goes nowhere. It may come from LIM_SNAPSHOT_ENCRYPTION_KEY, which
  // Gradle builds read too, so it is not an error.
  if (!parsed) return undefined;
  // The role names each key as an asset pattern, where * and ? would match other assets' names.
  // Limrun refuses both in snapshot keys too; this stops the create before anything is uploaded.
  for (const name of [...(parsed.key ? [parsed.key] : []), ...(parsed.restoreKeys ?? [])]) {
    if (/[*?]/.test(name)) throw new Error(`Snapshot key "${name}" must not contain * or ?.`);
  }
  const encryptionKey = flags['snapshot-encryption-key'];
  if (encryptionKey) checkSnapshotEncryptionKey(encryptionKey);
  const excludePaths = splitList(flags['snapshot-exclude-paths']);
  return {
    ...(parsed.key && { key: parsed.key }),
    ...(parsed.restoreKeys && { restoreKeys: parsed.restoreKeys }),
    ...(excludePaths && { excludePaths }),
    ...(encryptionKey && { encryptionKey }),
  };
}

/** The asset kind each platform saves its snapshots as. */
export const snapshotKinds = {
  macos: 'MacOSSnapshot',
  windows: 'WindowsSnapshot',
  chrome: 'ChromeSnapshot',
} as const satisfies Record<ScreenPlatform, string>;

/** What a snapshot's compat key names on each platform, for messages. */
export const snapshotCompat = {
  macos: 'macOS build',
  windows: 'Windows build or image lineage',
  chrome: 'Chromium major version',
} as const satisfies Record<ScreenPlatform, string>;

/** What each platform's snapshot holds, for messages: a VM's disk, Chrome's browser profile or a simulator. */
export const snapshotNouns = {
  ios: 'simulator snapshot',
  macos: 'disk snapshot',
  windows: 'disk snapshot',
  chrome: 'browser profile',
} as const satisfies Record<ScreenPlatform | 'ios', string>;

/**
 * The role permissions a desktop snapshot needs. A snapshot is an asset, so the instance reads the
 * names it restores, each as a prefix since a restore falls back to the newest name starting with
 * the key, and creates, uploads and updates the name it saves under.
 */
export function desktopSnapshotPermissions({ key, restoreKeys }: DesktopSnapshotFlags): string[] {
  const reads = restoreKeys ?? (key ? [key] : []);
  return [
    ...reads.map((name) => `asset:name/${name}*:read`),
    ...(key ? ['create', 'upload', 'update'].map((verb) => `asset:name/${key}:${verb}`) : []),
  ];
}

function restoreReasons(platform: DesktopPlatform): Record<string, string> {
  return {
    no_match: 'no snapshot matches the restore keys',
    compat_mismatch: `the snapshot was saved on another ${snapshotCompat[platform]}`,
    checksum: 'the downloaded snapshot did not match its checksum',
    disk_headroom: 'the instance does not have enough free disk space',
    transport: 'the transfer failed',
    extract: 'extracting the snapshot failed',
    key_missing: 'the snapshot is encrypted; pass its --snapshot-encryption-key',
    key_mismatch: 'the encryption key does not open the snapshot',
    not_eligible: 'the instance is being deleted',
    restore_deadline: 'the restore did not finish in time',
  };
}

const RESTORE_TERMINAL = new Set(['restored', 'skipped', 'failed']);

/** The part of a desktop client a restore uses. */
export interface SnapshotGuest {
  restoreSnapshot(options: DesktopSnapshotRequest): Promise<DesktopSnapshotProgress>;
}

/**
 * restoreDesktopSnapshot restores and reports progress, a line per phase and per download tenth.
 *
 * A guest restores at most once. A request to a guest that already ran its restore, such as a
 * reused instance, gets that restore's outcome as its first event; the disk is left as it is.
 *
 * An instance that takes no snapshot requests, such as one whose image keeps none, is left as it
 * booted, so that is a warning and the create goes on. Any other error may leave a restore
 * running, so it is thrown for the caller to stop at.
 */
export async function restoreDesktopSnapshot(
  platform: DesktopPlatform,
  guest: SnapshotGuest,
  flags: DesktopSnapshotFlags,
  info: (line: string) => void,
  warn: (line: string) => void = info,
): Promise<DesktopSnapshotProgress> {
  const started = Date.now();
  let lastPhase = '';
  let lastTenth = -1;
  let earlier: boolean | undefined;
  let result: DesktopSnapshotProgress;
  try {
    result = await guest.restoreSnapshot({
      ...(flags.key && { key: flags.key }),
      ...(flags.restoreKeys && { restoreKeys: flags.restoreKeys }),
      ...(flags.excludePaths && { excludePaths: flags.excludePaths }),
      ...(flags.encryptionKey && { encryptionKey: flags.encryptionKey }),
      onProgress: (progress) => {
        // A restore this request starts begins with a running phase; one that already ended
        // answers with its outcome alone.
        earlier ??= RESTORE_TERMINAL.has(progress.phase) && progress.reason !== 'not_eligible';
        if (earlier) return;
        if (progress.phase === 'downloading' && progress.totalBytes) {
          const tenth = Math.floor(((progress.doneBytes ?? 0) / progress.totalBytes) * 10);
          if (tenth === lastTenth) return;
          lastTenth = tenth;
          info(
            `Disk snapshot: downloading ${progress.key ?? ''} ${formatBytes(
              progress.doneBytes ?? 0,
            )} of ${formatBytes(progress.totalBytes)}`.replace('  ', ' '),
          );
        } else if (
          progress.phase !== lastPhase &&
          progress.phase !== 'restored' &&
          progress.phase !== 'skipped'
        ) {
          info(`Disk snapshot: ${progress.phase}...`);
        }
        lastPhase = progress.phase;
      },
    });
  } catch (err) {
    if (!refusedBeforeRestore(err)) throw err;
    const message = String((err as Error).message ?? err).replace(/\.$/, '');
    warn(`Disk snapshot: ${message}. Nothing is restored.`);
    return { phase: 'failed', message };
  }
  const seconds = Math.round((Date.now() - started) / 1000);
  const why = (result.reason && restoreReasons(platform)[result.reason]) ?? result.message ?? result.reason;
  // What a restore could not put back, such as files the guest refused.
  const warnIncomplete = () => {
    if (result.phase === 'restored' && result.message) warn(`Disk snapshot: ${result.message}.`);
  };
  if (earlier) {
    info(
      result.phase === 'restored' ?
        `Disk snapshot: this instance already restored ${
          result.key ?? 'a snapshot'
        }; its disk is kept as it is.`
      : `Disk snapshot: this instance already ran its restore, which ended ${result.phase}${
          why ? `: ${why}` : ''
        }. Nothing more is restored.`,
    );
    warnIncomplete();
    return result;
  }
  if (result.phase === 'restored') {
    info(`Disk snapshot: restored ${result.key ?? ''} in ${seconds}s.`.replace('  ', ' '));
    warnIncomplete();
  } else {
    info(
      `Disk snapshot: ${result.phase === 'skipped' ? 'nothing restored' : 'restore failed'}${
        why ? `: ${why}` : ''
      }. The instance starts without it.`,
    );
  }
  return result;
}

/**
 * Whether the instance takes no snapshot requests at all, so no restore can be running. An error
 * with an HTTP status can come after the instance accepted the request, or from a reused instance
 * that is still restoring other keys, so it is not one.
 */
function refusedBeforeRestore(err: unknown): boolean {
  return (
    err instanceof WindowsSnapshotUnavailableError || err instanceof MacosSnapshotEncryptionUnsupportedError
  );
}

/** How long a delete waits for the save's stream to open before going ahead. */
const SAVE_FOLLOW_OPEN_TIMEOUT_MS = 5_000;

/** The phases an iOS instance reports before a save starts, where the other platforms report none. */
const BEFORE_SAVE = new Set(['disabled', 'idle']);

/**
 * Deletes an instance through `remove`, which returns false when the instance did not exist, and
 * reports the save the instance runs first. Throws when the save was lost or its outcome is unknown.
 *
 * The follow starts before the delete, because a save can end within seconds.
 */
export async function deleteFollowingSave(
  platform: ScreenPlatform | 'ios',
  client: Limrun,
  id: string,
  remove: () => Promise<boolean>,
  info: (line: string) => void,
): Promise<void> {
  const noun = snapshotNouns[platform];
  const title = noun.charAt(0).toUpperCase() + noun.slice(1);
  const instances =
    platform === 'ios' ? client.iosInstances
    : platform === 'macos' ? client.macosInstances
    : platform === 'windows' ? client.windowsInstances
    : client.chromeInstances;
  const stop = new AbortController();
  let opened = () => {};
  const open = new Promise<void>((resolve) => (opened = resolve));
  const following = instances
    .followSnapshot(id, {
      signal: stop.signal,
      onOpen: () => opened(),
      onUpdate: ({ save }) => {
        if (save && !BEFORE_SAVE.has(save.phase))
          info(`${title}: ${save.phase}${save.message ? `: ${save.message}` : ''}`);
      },
    })
    .then(
      (result) => ({ result }),
      (error: unknown) => ({ error }),
    );
  let openTimer: NodeJS.Timeout | undefined;
  await Promise.race([
    open,
    following,
    new Promise((resolve) => (openTimer = setTimeout(resolve, SAVE_FOLLOW_OPEN_TIMEOUT_MS))),
  ]);
  clearTimeout(openTimer);

  let existed: boolean;
  try {
    existed = await remove();
  } catch (err) {
    stop.abort();
    throw err;
  }
  const followed = await following;
  const unknown = `The instance is gone, and the outcome of its ${noun} save could not be read.`;
  if ('error' in followed) {
    const { error } = followed;
    if (error instanceof SnapshotSaveGoneError) {
      if (existed) throw new Error(unknown);
      info(`The instance was already gone, so it had no ${noun} save to report.`);
      return;
    }
    if (error instanceof SnapshotSaveTimeoutError) {
      throw new Error(`Timed out waiting for the ${noun} save; it may still finish.`);
    }
    throw new Error(
      `Could not follow the ${noun} save: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  const { snapshot, gone } = followed.result;
  if (!snapshot.save || snapshot.save.phase === 'disabled') {
    info(`The instance reported no ${noun} save.`);
  } else if (gone) {
    throw new Error(unknown);
  } else if (!['published', 'saved', 'skipped'].includes(snapshot.save.phase)) {
    throw new Error(`The ${noun} was not ${platform === 'ios' ? 'saved' : 'published'}.`);
  }
}
