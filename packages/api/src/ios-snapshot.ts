import { LimrunError } from './core/error';

/**
 * A simulator snapshot: the installed user apps, their data, app group containers, the keychain
 * and supported privacy permissions, restored at creation and saved at termination. Keys are
 * shared by the whole organization and the last save wins.
 */
export type IosSnapshotConfig = {
  /**
   * Restore this key and save back to it at termination. Up to 128 characters: a letter or digit,
   * followed by letters, digits or `._-@:+`. A new key starts clean and the first save creates it.
   */
  key: string;
  /**
   * `server` (the default) restores before the instance becomes ready. `client` returns
   * `status.snapshot.restore.downloadUrl` and leaves the restore to the caller, who must then call
   * `POST /v1/ios_instances/{id}/device_state/ready` before the instance can save.
   */
  restoreMode?: 'server' | 'client';
};

/**
 * `restored` applied the saved state. `empty` found nothing under the key, so the simulator starts
 * clean and the save creates the snapshot. `failed` leaves the instance ready with saving disabled,
 * because the restore may have left partial state. `pending` has not finished; in client mode it
 * stays pending until the caller reports the restore done. `disabled` means no key is set.
 */
export type IosSnapshotRestorePhase = 'disabled' | 'pending' | 'restored' | 'empty' | 'failed';

/**
 * `idle` saves at termination. `disabled` means no key is set or the restore did not succeed. The
 * other phases appear while the instance terminates.
 */
export type IosSnapshotSavePhase =
  | 'disabled'
  | 'idle'
  | 'requested'
  | 'saved'
  | 'skipped'
  | 'failed'
  | 'timed_out';

export type IosSnapshotRestoreStatus = {
  phase: IosSnapshotRestorePhase;
  /**
   * Client restore mode only: pass it to the simulator's `importDeviceState` command. An empty
   * string means nothing is saved. It is a presigned URL, so do not log it.
   */
  downloadUrl?: string;
  reason?: string;
  message?: string;
};

export type IosSnapshotSaveStatus = {
  phase: IosSnapshotSavePhase;
  reason?: string;
  message?: string;
  sizeBytes?: number;
};

/** How the restore went, and what the save will do or how it ended. */
export type IosInstanceSnapshot = {
  restore: IosSnapshotRestoreStatus;
  save: IosSnapshotSaveStatus;
};

/**
 * What a client tells a running simulator about its snapshot. The key and the encryption key live
 * only in the simulator's memory, never on its spec, so the instance's role must allow the key:
 * read on its asset name, and create, upload and update to save it. The asset name of snapshot key
 * `k` is `shared/k`. Create the instance without `spec.snapshot` to use it.
 */
export type IosSnapshotRequest = {
  /** Restore this key and save back to it at termination. Set once. */
  key?: string;
  /**
   * A base64 AES-256 key, 32 random bytes, that encrypts the save and decrypts the restore. Limrun
   * stores no copy, so a lost key makes the snapshot unreadable. Generate one with
   * `openssl rand -base64 32`.
   */
  encryptionKey?: string;
};

/** A snapshot request, and how to watch the restore it starts. */
export type IosSnapshotRestoreOptions = IosSnapshotRequest & {
  /** Called once per distinct restore state, including the state the request answers with. */
  onUpdate?: (snapshot: IosSnapshotRequestStatus) => void;
  /** How long to wait for the restore to end. */
  timeoutMs?: number;
};

/**
 * How far a requested restore got, in the vocabulary Gradle's snapshot requests use. `skipped`
 * found nothing under the key, so the simulator starts clean and the save creates the snapshot.
 * `failed` with reason `key_missing` or `key_mismatch` may be retried with another encryption key;
 * until one opens the snapshot, the instance does not save.
 */
export type IosSnapshotRequestRestorePhase = 'disabled' | 'downloading' | 'restored' | 'skipped' | 'failed';

/** How far the save got. It runs while the instance terminates. */
export type IosSnapshotRequestSavePhase =
  | 'disabled'
  | 'idle'
  | 'archiving'
  | 'uploading'
  | 'published'
  | 'skipped'
  | 'failed';

/** The simulator's own report of a snapshot request, as `POST` and `GET /snapshot` answer it. */
export type IosSnapshotRequestStatus = {
  restore: {
    phase: IosSnapshotRequestRestorePhase;
    reason?: string;
    message?: string;
    /** The key the request named. */
    key?: string;
    /** The downloaded archive's size. */
    bytes?: number;
    startedAt?: string;
    finishedAt?: string;
    durationMs?: number;
  };
  save: {
    phase: IosSnapshotRequestSavePhase;
    reason?: string;
    message?: string;
    key?: string;
    bytes?: number;
    startedAt?: string;
    finishedAt?: string;
  };
};

/** Phases past which a requested restore does nothing more. */
export function isIosRequestRestoreTerminal(phase: IosSnapshotRequestRestorePhase): boolean {
  return phase === 'disabled' || phase === 'restored' || phase === 'skipped' || phase === 'failed';
}

/**
 * The simulator answered a snapshot request with 404: its image may predate snapshot requests. It
 * is not a NotFoundError, so a caller does not take a running instance for a gone one.
 */
export class IosSnapshotRequestUnavailableError extends LimrunError {
  constructor() {
    super('Simulator snapshot requests are unavailable; this instance may predate them.');
    this.name = 'IosSnapshotRequestUnavailableError';
  }
}

export class IosSnapshotTimeoutError extends Error {
  constructor(
    readonly timeoutMs: number,
    readonly snapshot: IosSnapshotRequestStatus | undefined,
  ) {
    super(
      `Timed out after ${Math.round(
        timeoutMs / 1000,
      )}s waiting for the simulator snapshot restore to finish` +
        (snapshot ? ` (last phase: ${snapshot.restore.phase})` : ''),
    );
    this.name = 'IosSnapshotTimeoutError';
  }
}
