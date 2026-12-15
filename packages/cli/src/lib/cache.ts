import type { GradleSnapshotRequest, XcodeCacheConfig } from '@limrun/api';
import { formatDurationMs, parseDurationSeconds } from './duration';

/**
 * The part of a disk snapshot status these lines read. Xcode's cache and Gradle's snapshot both
 * have it, so one set of renderers keeps the two products' output the same.
 */
export type SnapshotRestoreState = {
  phase: string;
  reason?: string;
  message?: string;
  matchedKey?: string;
  matchKind?: 'exact_hit' | 'prefix_hit';
  skippedKeys?: { key: string; reason: string }[];
  source?: string;
  bytes?: number;
  startedAt?: string;
  finishedAt?: string;
};

export type SnapshotSaveState = {
  phase: string;
  reason?: string;
  message?: string;
  /** Xcode's name for the key the save publishes under. */
  cacheKey?: string;
  /** Gradle's name for the key the save publishes under. */
  key?: string;
  bytes?: number;
  startedAt?: string;
  finishedAt?: string;
};

export type SnapshotState = { restore: SnapshotRestoreState; save: SnapshotSaveState };

// The oclif flag definitions live in ./cache-flags so that everything here stays importable
// without oclif, which is what lets the root test suite cover it.

export type BuildSnapshotConfig = XcodeCacheConfig & { ttlSeconds?: number };

export type CacheFlags = {
  'snapshot-ttl'?: string | undefined;
  'no-snapshot'?: boolean | undefined;
  'snapshot-key'?: string | undefined;
  'snapshot-restore-keys'?: string | undefined;
  'snapshot-paths'?: string | undefined;
  'cache-key'?: string | undefined;
  'cache-restore-keys'?: string | undefined;
  'cache-paths'?: string | undefined;
};

/** The cache configuration a create request carries, or undefined for an ordinary instance. */
export function parseSnapshotConfig(flags: CacheFlags): BuildSnapshotConfig | undefined {
  const key = (flags['snapshot-key'] ?? flags['cache-key'])?.trim() || undefined;
  const restoreKeys = splitList(flags['snapshot-restore-keys'] ?? flags['cache-restore-keys']);
  const paths = splitList(flags['snapshot-paths'] ?? flags['cache-paths']);
  const ttl = flags['snapshot-ttl'];
  let ttlSeconds: number | undefined;
  if (ttl !== undefined) {
    const days = /^(\d+)d$/.exec(ttl);
    ttlSeconds = days ? Number(days[1]) * 86400 : parseDurationSeconds(ttl);
    if (!Number.isSafeInteger(ttlSeconds) || ttlSeconds <= 0 || ttlSeconds > 2147483647) {
      throw new Error('--snapshot-ttl must be a positive duration of at most 2147483647 seconds.');
    }
    if (!key && restoreKeys) throw new Error('--snapshot-ttl needs a save key with --snapshot-restore-keys.');
  }
  if (flags['no-snapshot'] && (key || restoreKeys || paths || ttlSeconds)) {
    throw new Error('--no-snapshot cannot be combined with other snapshot options.');
  }
  if (!key && !restoreKeys && !paths && !ttlSeconds) {
    return undefined;
  }
  return {
    ...(ttlSeconds ? { ttlSeconds } : {}),
    ...(key ? { key } : {}),
    ...(restoreKeys ? { restoreKeys } : {}),
    ...(paths ? { paths } : {}),
  };
}

/**
 * The Gradle create field for a snapshot configuration. A Gradle snapshot has no paths: it keeps a
 * fixed set of build state, so the flags never offer them.
 */
export function gradleSnapshotConfig(
  config: BuildSnapshotConfig | undefined,
): Omit<BuildSnapshotConfig, 'paths'> | undefined {
  if (!config) return undefined;
  return {
    ...(config.ttlSeconds ? { ttlSeconds: config.ttlSeconds } : {}),
    ...(config.key ? { key: config.key } : {}),
    ...(config.restoreKeys ? { restoreKeys: config.restoreKeys } : {}),
  };
}

/** Refuses a --snapshot-encryption-key the instance would refuse, before anything is created. */
export function checkSnapshotEncryptionKey(encryptionKey: string): void {
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(encryptionKey) || Buffer.from(encryptionKey, 'base64').length !== 32) {
    throw new Error(
      '--snapshot-encryption-key must be 32 bytes in standard base64. Generate one with: openssl rand -base64 32',
    );
  }
}

/**
 * The request that sends a Gradle snapshot's names and encryption key to the instance itself, so
 * neither lands on its spec. It refuses a malformed key before anything is created.
 */
export function gradleSnapshotRequest(
  config: BuildSnapshotConfig | undefined,
  encryptionKey: string,
): GradleSnapshotRequest {
  checkSnapshotEncryptionKey(encryptionKey);
  if (!config?.key && !config?.restoreKeys) {
    throw new Error(
      '--snapshot-encryption-key needs --snapshot-key, or a Git origin to derive the key from.',
    );
  }
  return {
    ...(config.key ? { key: config.key } : {}),
    ...(config.restoreKeys ? { restoreKeys: config.restoreKeys } : {}),
    encryptionKey,
  };
}

/**
 * The role permissions a Gradle snapshot request needs. Snapshot key `k` is the asset `shared/k`.
 * The instance reads the names it restores, each as a prefix since a restore falls back to the
 * newest name starting with the key, and creates, uploads and updates the name it saves under.
 */
export function gradleSnapshotPermissions({ key, restoreKeys }: GradleSnapshotRequest): string[] {
  const reads = restoreKeys ?? (key ? [key] : []);
  return [
    ...reads.map((name) => `asset:name/shared/${name}*:read`),
    ...(key ? ['create', 'upload', 'update'].map((verb) => `asset:name/shared/${key}:${verb}`) : []),
  ];
}

/** The asset permissions a simulator's role needs to restore and save the snapshot `key` names. */
export function iosSnapshotPermissions(key: string): string[] {
  return ['read', 'create', 'upload', 'update'].map((verb) => `asset:name/shared/${key}:${verb}`);
}

/** @deprecated Use parseSnapshotConfig. */
export const parseCacheConfig = parseSnapshotConfig;

/** splitList reads a comma-separated flag, undefined when it names nothing. */
export function splitList(value: string | undefined): string[] | undefined {
  if (!value) return undefined;
  const items = value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  return items.length > 0 ? items : undefined;
}

/** Whether a config asks for a restore at all, which is what makes create block. */
export function wantsRestore(config: XcodeCacheConfig | undefined): boolean {
  return !!config && ((config.restoreKeys?.length ?? 0) > 0 || !!config.key);
}

const RESTORE_PROGRESS: Record<string, string> = {
  pending: 'waiting for the build sandbox',
  placing: 'preparing the workspace directory',
  downloading: 'downloading the archive',
  materializing: 'unpacking the archive into the workspace',
  extracting: 'extracting the archive into the build sandbox',
};

const SAVE_PROGRESS: Record<string, string> = {
  idle: 'waiting for the build sandbox to stop',
  requested: 'asking the build sandbox to save',
  quiescing: 'stopping the build sandbox',
  archiving: 'archiving the workspace',
  uploading: 'uploading the archive',
  verifying: 'verifying the upload',
};

const REASONS: Record<string, string> = {
  no_match: 'no archive matched the restore keys',
  in_use: 'the stable workspace directory is in use by another instance',
  link_conflict: 'the stable workspace directory conflicts with an existing one',
  unsupported_node: 'the node this instance landed on has no cache storage configured',
  checksum: 'the archive checksum did not match',
  directory_key_mismatch: 'the archive belongs to a different workspace directory',
  root_name_mismatch: 'the archive was built under a different project root name',
  scope_mismatch: 'the archive stores a different set of paths',
  xcode_version_mismatch: 'the archive was built with a different Xcode',
  disk_headroom: 'the node does not have enough free disk space',
  transport: 'the transfer failed',
  publish_deadline: 'publication ran past the time limit',
  no_pod: 'the instance had no node left to publish from',
  compat_mismatch: 'the snapshot was saved by a build sandbox with different toolchains',
  not_eligible: 'no build succeeded since the last sync',
  unsupported: 'the build sandbox image does not support disk snapshots',
  archive: 'archiving the build sandbox failed',
  extract: 'extracting the archive failed',
  restore_deadline: 'the restore ran past the time limit',
  not_requested: 'no client asked for the restore in time',
  save_deadline: 'publication ran past the time limit',
  key_missing: 'no --snapshot-encryption-key for an encrypted snapshot',
  key_mismatch: 'wrong --snapshot-encryption-key',
};

function explain(reason: string | undefined): string | undefined {
  if (!reason) return undefined;
  return REASONS[reason] ?? reason;
}

/** A line for a phase that is still moving, or undefined for phases with nothing to say. */
export function restoreProgressLine(cache: SnapshotState): string | undefined {
  const text = RESTORE_PROGRESS[cache.restore.phase];
  return text ? `Disk snapshot restore: ${text}...` : undefined;
}

export function saveProgressLine(cache: SnapshotState): string | undefined {
  const text = SAVE_PROGRESS[cache.save.phase];
  return text ? `Disk snapshot publish: ${text}...` : undefined;
}

/**
 * How the restore ended, in one line, plus whether it is the kind of ending a caller reacts to.
 * A cold instance is a normal outcome; only `failed` means the warm workspace that was asked
 * for is not there and something is actually wrong.
 */
export function restoreOutcome(cache: SnapshotState, fallbackMs: number): { line: string; failed: boolean } {
  const restore = cache.restore;
  const took = ` in ${formatDurationMs(durationMs(restore, fallbackMs))}`;
  switch (restore.phase) {
    case 'restored': {
      const from = restore.matchedKey ? ` from ${restore.matchedKey}` : '';
      const kind = restore.matchKind === 'prefix_hit' ? ' (prefix match)' : '';
      const size = restore.bytes ? `, ${formatBytes(restore.bytes)}` : '';
      const via =
        restore.source === 'tag' ? ' via the regional accelerator'
        : restore.source === 'tigris' || restore.source === 'direct' ? ' direct from object storage'
        : '';
      return { line: `Disk snapshot restored${from}${kind}${size}${via}${took}.`, failed: false };
    }
    case 'failed': {
      const why = explain(restore.reason);
      const detail = restore.message ? `: ${restore.message}` : '';
      return {
        line: `Disk snapshot restore failed${
          why ? ` — ${why}` : ''
        }${detail}${took}. Continuing with a cold workspace.`,
        failed: true,
      };
    }
    default: {
      const why = explain(restore.reason);
      return {
        line: `No disk snapshot restored${why ? ` — ${why}` : ''}. Continuing with a cold workspace.`,
        failed: false,
      };
    }
  }
}

/** The keys resolution passed over, as indented lines, so a miss is explainable. */
export function skippedKeyLines(cache: SnapshotState): string[] {
  return (cache.restore.skippedKeys ?? []).map(
    (skipped) => `  ${skipped.key}: ${explain(skipped.reason) ?? skipped.reason}`,
  );
}

export function saveOutcome(cache: SnapshotState, fallbackMs: number): { line: string; failed: boolean } {
  const save = cache.save;
  const took = ` in ${formatDurationMs(durationMs(save, fallbackMs))}`;
  const why = explain(save.reason);
  switch (save.phase) {
    case 'published': {
      const key = save.cacheKey ?? save.key;
      const under = key ? ` under ${key}` : '';
      const size = save.bytes ? `, ${formatBytes(save.bytes)}` : '';
      return { line: `Disk snapshot published${under}${size}${took}.`, failed: false };
    }
    case 'failed':
      return {
        line: `Disk snapshot publish failed${why ? ` — ${why}` : ''}${
          save.message ? `: ${save.message}` : ''
        }${took}.`,
        failed: true,
      };
    case 'timed_out':
      return {
        line: `Disk snapshot publish timed out${took}. The previous archive is untouched.`,
        failed: true,
      };
    default:
      return { line: `Nothing published${why ? ` — ${why}` : ''}.`, failed: false };
  }
}

/**
 * Server-measured duration when the status carries both ends, since that is the time the
 * transfer actually took rather than the time this process spent watching it.
 */
function durationMs(status: SnapshotRestoreState | SnapshotSaveState, fallbackMs: number): number {
  if (status.startedAt && status.finishedAt) {
    const started = Date.parse(status.startedAt);
    const finished = Date.parse(status.finishedAt);
    if (!Number.isNaN(started) && !Number.isNaN(finished) && finished >= started) {
      return finished - started;
    }
  }
  return fallbackMs;
}

export function formatBytes(bytes: number): string {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  const rounded = unit === 0 || value >= 100 ? Math.round(value) : Number(value.toFixed(1));
  return `${rounded} ${units[unit]}`;
}
