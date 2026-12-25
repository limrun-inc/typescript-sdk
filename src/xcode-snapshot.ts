import { LimrunError } from './core/error';
import {
  followXcodeCache,
  isRestoreTerminal,
  isSaveTerminal,
  XcodeCacheGoneError,
  XcodeCacheTimeoutError,
  type XcodeCacheFollowOptions,
  type XcodeCacheFollowTarget,
  type XcodeCacheRestorePhase,
  type XcodeCacheRestoreStatus,
  type XcodeCacheSavePhase,
  type XcodeCacheSaveStatus,
  type XcodeCacheSide,
  type XcodeCacheSkippedKey,
  type XcodeInstanceCache,
} from './xcode-cache';

/** A disk snapshot of the Xcode workspace, restored at creation and published at termination. */
export type XcodeSnapshotConfig = {
  /** Maximum age of the saved archive in seconds, counted from publication. Defaults to 30 days. */
  ttlSeconds?: number;
  /** Save under this organization-scoped key at termination. Defaults to restoring this key too. */
  key?: string;
  /** Restore in order, trying an exact match then the newest literal-prefix match for each entry. */
  restoreKeys?: string[];
  /** Paths to save, fixed at creation. Omit to preserve the whole workspace. */
  paths?: string[];
};
export type XcodeSnapshotRestorePhase = XcodeCacheRestorePhase;
export type XcodeSnapshotSavePhase = XcodeCacheSavePhase;
export type XcodeSnapshotRestoreStatus = XcodeCacheRestoreStatus;
export type XcodeSnapshotSkippedKey = XcodeCacheSkippedKey;
export type XcodeSnapshotSide = XcodeCacheSide;
export type XcodeSnapshotFollowTarget = XcodeCacheFollowTarget;

export type XcodeSnapshotSaveStatus = Omit<XcodeCacheSaveStatus, 'cacheKey'> & {
  /** Destination key the workspace is published under. */
  snapshotKey?: string;
};

export type XcodeInstanceSnapshot = {
  config?: XcodeSnapshotConfig;
  restore: XcodeSnapshotRestoreStatus;
  save: XcodeSnapshotSaveStatus;
};

export type XcodeSnapshotFollowOptions = Omit<XcodeCacheFollowOptions, 'onUpdate'> & {
  /** Called once per distinct state, including the initial state. */
  onUpdate?: (snapshot: XcodeInstanceSnapshot) => void;
};

/** How to give a running instance the key of its encrypted disk snapshot, and watch the restore. */
export type XcodeSnapshotRestoreOptions = {
  /**
   * A base64 AES-256 key, 32 random bytes, that encrypts the save and decrypts the restore. Limrun
   * stores no copy, so a lost key makes the snapshot unreadable. Generate one with
   * `openssl rand -base64 32`.
   */
  encryptionKey: string;
  /** Called once per distinct restore state, including the state the request answers with. */
  onUpdate?: (snapshot: XcodeInstanceSnapshot) => void;
  /** How long to wait for the restore to end. The instance bounds it at fifteen minutes. */
  timeoutMs?: number;
};

/**
 * The instance answered a snapshot request with 404 or 405: its image predates encrypted Xcode
 * snapshots, or it no longer exists. It is not a NotFoundError, so a caller does not take a running
 * instance for a gone one.
 */
export class XcodeSnapshotRequestUnavailableError extends LimrunError {
  constructor() {
    super('Encrypted disk snapshots are unavailable; this instance may predate them or no longer exist.');
    this.name = 'XcodeSnapshotRequestUnavailableError';
  }
}

/** The build daemon's own snapshot report, which names phases as the daemon does. */
export type XcodeDaemonSnapshotReport = {
  restore: Omit<XcodeCacheRestoreStatus, 'phase' | 'matchedKey' | 'source'> & {
    phase: string;
    key?: string;
    source?: string;
  };
  save: Omit<XcodeCacheSaveStatus, 'phase' | 'cacheKey'> & { phase: string; key?: string };
};

const DAEMON_RESTORE_PHASES: Record<string, XcodeCacheRestorePhase> = {
  restoring: 'placing',
  extracting: 'materializing',
};
const DAEMON_REASONS: Record<string, string> = {
  compat_mismatch: 'xcode_version_mismatch',
  save_deadline: 'publish_deadline',
};

/**
 * The daemon's report in the shape `getCache` returns, so one set of readers handles both. Director
 * renames the same phases, reasons and sources when it mirrors the report onto the instance.
 */
export function cacheFromDaemon({ restore, save }: XcodeDaemonSnapshotReport): XcodeInstanceCache {
  const { key, phase, reason, source, ...rest } = restore;
  const { key: cacheKey, ...saved } = save;
  return {
    restore: {
      ...rest,
      phase: DAEMON_RESTORE_PHASES[phase] ?? (phase as XcodeCacheRestorePhase),
      ...(reason && { reason: DAEMON_REASONS[reason] ?? reason }),
      ...(key && { matchedKey: key }),
      ...(source && { source: (source === 'direct' ? 'tigris' : source) as 'tag' | 'tigris' }),
    },
    save: {
      ...saved,
      phase: (save.phase === 'requested' ? 'quiescing' : save.phase) as XcodeCacheSavePhase,
      ...(save.reason && { reason: DAEMON_REASONS[save.reason] ?? save.reason }),
      ...(cacheKey && { cacheKey }),
    },
  };
}

export type XcodeSnapshotFollowResult = {
  snapshot: XcodeInstanceSnapshot;
  /** True if the instance disappeared before reaching a terminal phase. */
  gone: boolean;
};

/** The instance disappeared before reporting its disk snapshot state. */
export class XcodeSnapshotGoneError extends XcodeCacheGoneError {
  constructor(instanceId: string) {
    super(instanceId);
    this.name = 'XcodeSnapshotGoneError';
    this.message = `Instance ${instanceId} was gone before it reported any disk snapshot status`;
  }
}

export class XcodeSnapshotTimeoutError extends XcodeCacheTimeoutError {
  readonly snapshot: XcodeInstanceSnapshot | undefined;

  constructor(error: XcodeCacheTimeoutError) {
    super(error.side, error.timeoutMs, error.cache);
    this.name = 'XcodeSnapshotTimeoutError';
    this.message = error.message.replace('the cache ', 'the disk snapshot ');
    this.snapshot = error.cache ? snapshotFromCache(error.cache) : undefined;
  }
}

// Keep the wire format stable so new clients can use existing servers and saved workspaces.
export function snapshotFromCache(cache: XcodeInstanceCache): XcodeInstanceSnapshot {
  const { cacheKey, ...save } = cache.save;
  return {
    ...cache,
    save: { ...save, ...(cacheKey !== undefined ? { snapshotKey: cacheKey } : {}) },
  };
}

export function isSnapshotTerminal(snapshot: XcodeInstanceSnapshot, side: XcodeSnapshotSide): boolean {
  return side === 'restore' ? isRestoreTerminal(snapshot.restore.phase) : isSaveTerminal(snapshot.save.phase);
}

/** Follow restoration or publication until it ends, the instance disappears, or the wait times out. */
export async function followXcodeSnapshot(
  target: XcodeSnapshotFollowTarget,
  options: XcodeSnapshotFollowOptions = {},
): Promise<XcodeSnapshotFollowResult> {
  const { onUpdate, ...rest } = options;
  try {
    const result = await followXcodeCache(target, {
      ...rest,
      ...(onUpdate ? { onUpdate: (cache: XcodeInstanceCache) => onUpdate(snapshotFromCache(cache)) } : {}),
    });
    return { snapshot: snapshotFromCache(result.cache), gone: result.gone };
  } catch (error) {
    if (error instanceof XcodeCacheGoneError) throw new XcodeSnapshotGoneError(error.instanceId);
    if (error instanceof XcodeCacheTimeoutError) throw new XcodeSnapshotTimeoutError(error);
    throw error;
  }
}
