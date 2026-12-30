import { followDaemonSnapshot } from '../internal/daemon-snapshot';
import { type TokenSource } from '../token-source';

/** A disk snapshot restore's progress, as a macOS or Windows instance reports it. */
export interface DesktopSnapshotProgress {
  /**
   * The restore's phase. A request with neither `key` nor `restoreKeys` restores nothing and
   * reports the save the instance runs when it terminates instead: the phase is then the save's,
   * such as `idle`.
   */
  phase: 'resolving' | 'downloading' | 'extracting' | 'restored' | 'skipped' | 'failed' | string;
  /** The asset name the restore matched. */
  key?: string;
  matchKind?: 'exact_hit' | 'prefix_hit' | string;
  /** Whether the bytes came through the regional accelerator or straight from storage. */
  source?: 'tag' | 'direct' | string;
  totalBytes?: number;
  doneBytes?: number;
  reason?: string;
  message?: string;
}

/** What both desktops' `restoreSnapshot` take; each documents the fields for its guest. */
export interface DesktopSnapshotRequest {
  key?: string;
  restoreKeys?: string[];
  encryptionKey?: string;
  excludePaths?: string[];
  onProgress?: (progress: DesktopSnapshotProgress) => void;
  timeoutMs?: number;
}

/** How a platform's instance bounds a restore, and what its 404 on the request means. */
export interface DesktopSnapshotPlatform {
  /** How long to wait when the caller gives no `timeoutMs`: past the instance's own bound. */
  defaultTimeoutMs: number;
  unavailableError: () => Error;
}

/**
 * Sends the request with POST /snapshot and follows the restore until it ends, calling
 * `onProgress` once per distinct state. A 404 on the request rejects with `unavailableError`.
 */
export async function restoreDesktopSnapshot(
  apiUrl: string,
  token: string | TokenSource,
  { onProgress, key, restoreKeys, encryptionKey, excludePaths, timeoutMs }: DesktopSnapshotRequest,
  { defaultTimeoutMs, unavailableError }: DesktopSnapshotPlatform,
): Promise<DesktopSnapshotProgress> {
  timeoutMs ??= defaultTimeoutMs;
  const request = {
    ...(key !== undefined && { key }),
    ...(restoreKeys !== undefined && { restoreKeys }),
    ...(encryptionKey !== undefined && { encryptionKey }),
    ...(excludePaths !== undefined && { excludePaths }),
  };
  // A request for no restore reports the save, as signaling does.
  const restores = (restoreKeys ?? (key !== undefined ? [key] : [])).length > 0;
  let last: DesktopSnapshotProgress | undefined;
  let reported = '';
  await followDaemonSnapshot<DesktopSnapshotReport>({
    apiUrl,
    token,
    request,
    timeoutMs,
    onStatus: (report) => {
      last = desktopSnapshotProgress(report, restores);
      const seen = `${last.phase}/${last.reason ?? ''}/${last.doneBytes ?? ''}`;
      if (seen !== reported) {
        reported = seen;
        onProgress?.(last);
      }
      return !restores || RESTORE_TERMINAL.has(report.restore.phase);
    },
    unavailableError,
    timeoutError: () =>
      new Error(
        `Timed out after ${Math.round(timeoutMs / 1000)}s waiting for the disk snapshot restore to finish` +
          (last ? ` (last phase: ${last.phase})` : ''),
      ),
  });
  return last!;
}

const RESTORE_TERMINAL = new Set(['disabled', 'restored', 'skipped', 'failed']);

/** The status macOS and Windows instances answer POST and GET /snapshot with. */
type DesktopSnapshotReport = {
  restore: {
    phase: string;
    key?: string;
    matchKind?: string;
    source?: string;
    bytes?: number;
    doneBytes?: number;
    reason?: string;
    message?: string;
  };
  save: { phase: string; key?: string; reason?: string; message?: string };
};

/** The report in the shape signaling's progress events have, which `restoreSnapshot` returns. */
function desktopSnapshotProgress(
  { restore, save }: DesktopSnapshotReport,
  restores: boolean,
): DesktopSnapshotProgress {
  if (!restores) {
    return {
      phase: save.phase,
      ...(save.key && { key: save.key }),
      ...(save.reason && { reason: save.reason }),
      ...(save.message && { message: save.message }),
    };
  }
  return {
    phase: restore.phase,
    ...(restore.key && { key: restore.key }),
    ...(restore.matchKind && { matchKind: restore.matchKind }),
    ...(restore.source && { source: restore.source }),
    ...(restore.bytes && { totalBytes: restore.bytes, doneBytes: restore.doneBytes ?? 0 }),
    // A download that has not learned its total yet still reports its progress.
    ...(!restore.bytes && restore.doneBytes && { doneBytes: restore.doneBytes }),
    ...(restore.reason && { reason: restore.reason }),
    ...(restore.message && { message: restore.message }),
  };
}
