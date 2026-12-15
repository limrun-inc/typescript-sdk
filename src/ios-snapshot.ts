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
 * stays pending until the caller reports the restore done.
 */
export type IosSnapshotRestorePhase = 'pending' | 'restored' | 'empty' | 'failed';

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

/** How the restore went and what the save will do. Only the create response carries it. */
export type IosInstanceSnapshot = {
  restore: IosSnapshotRestoreStatus;
  save: IosSnapshotSaveStatus;
};
