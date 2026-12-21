import type { SessionArtifact } from '@limrun/api';
import { sessionArtifactTable } from './session-artifacts';

const recording = {
  id: 'rec-1',
  kind: 'recording',
  startedAt: '2026-12-17T15:47:34Z',
  stoppedAt: '2026-12-17T15:47:50Z',
  sizeBytes: 2048,
  expiresAt: '2026-12-20T15:47:50Z',
} as SessionArtifact;

describe('sessionArtifactTable', () => {
  it('leaves out the App column when no artifact names an app', () => {
    const { headers, rows } = sessionArtifactTable([recording]);
    expect(headers).toEqual(['ID', 'Started', 'Stopped', 'Size', 'Expires']);
    expect(rows[0]).toHaveLength(headers.length);
  });

  it('shows the App column when an artifact names an app', () => {
    const appLog = {
      ...recording,
      id: 'log-1',
      kind: 'appLog',
      bundleId: 'com.example.app',
    } as SessionArtifact;
    const { headers, rows } = sessionArtifactTable([recording, appLog]);
    expect(headers).toEqual(['ID', 'App', 'Started', 'Stopped', 'Size', 'Expires']);
    expect(rows.map((r) => r[1])).toEqual(['', 'com.example.app']);
  });
});
