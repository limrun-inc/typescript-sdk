import type { SessionArtifact } from '@limrun/api';
import { formatBinaryBytes } from './bytes';

/**
 * Table rows for persisted session artifacts, shared by the recordings,
 * app-logs, and events list commands of both platforms. The download URL is
 * presigned and long, so the table keeps it out; --json carries it.
 */
export function sessionArtifactTable(artifacts: SessionArtifact[]): {
  headers: string[];
  rows: string[][];
} {
  // Only app logs name an app; a screen recording covers the whole screen, so its table has no
  // App column.
  const withApp = artifacts.some((a) => a.bundleId);
  const headers = ['ID', ...(withApp ? ['App'] : []), 'Started', 'Stopped', 'Size', 'Expires'];
  const rows = artifacts.map((a) => [
    a.id,
    ...(withApp ? [a.bundleId ?? ''] : []),
    a.startedAt ?? '',
    a.stoppedAt ?? '',
    a.sizeBytes !== undefined ? formatBinaryBytes(a.sizeBytes) : '',
    a.expiresAt ?? '',
  ]);
  return { headers, rows };
}
