import type { Limrun } from './client';
import { followPhaseStream } from './internal/instance-phase-stream';
import { path } from './internal/utils/path';

/**
 * What a macOS or Windows instance does with its disk, or a Chrome instance with its browser
 * profile, when it terminates. `save` is absent until the instance is deleted, and stays absent
 * when nothing is saved.
 */
export type InstanceSnapshotSave = {
  save?: {
    phase:
      | 'requested'
      | 'quiescing'
      | 'archiving'
      | 'uploading'
      | 'published'
      | 'skipped'
      | 'failed'
      | 'timed_out'
      | string;
    reason?: string;
    message?: string;
  };
};

export type SnapshotSaveFollowOptions = {
  /** Called once per distinct state, including the state the stream opens with. */
  onUpdate?: (snapshot: InstanceSnapshotSave) => void;
  /**
   * Called when the stream is open, and again after each reconnect. Wait for the first call before
   * deleting the instance: a save can end within seconds, and its outcome is not readable later.
   */
  onOpen?: () => void;
  /** How long to wait for the save to end. The server bounds a save at ten minutes. */
  timeoutMs?: number;
  signal?: AbortSignal;
};

export type SnapshotSaveFollowResult = {
  /** The last state seen, terminal unless the instance was gone first. */
  snapshot: InstanceSnapshotSave;
  /** True if the instance disappeared before a save reached a terminal phase. */
  gone: boolean;
};

/** The instance was gone before the stream opened, so nothing is known of its save. */
export class SnapshotSaveGoneError extends Error {
  constructor(readonly instanceId: string) {
    super(`Instance ${instanceId} was gone before it reported any save`);
    this.name = 'SnapshotSaveGoneError';
  }
}

export class SnapshotSaveTimeoutError extends Error {
  constructor(
    readonly timeoutMs: number,
    readonly snapshot: InstanceSnapshotSave | undefined,
  ) {
    super(
      `Timed out after ${Math.round(timeoutMs / 1000)}s waiting for the save to finish` +
        (snapshot?.save ? ` (last phase: ${snapshot.save.phase})` : ''),
    );
    this.name = 'SnapshotSaveTimeoutError';
  }
}

const TERMINAL = new Set(['published', 'skipped', 'failed', 'timed_out']);

/** Whether nothing more will happen to the save. */
export function isSnapshotSaveTerminal({ save }: InstanceSnapshotSave): boolean {
  return save !== undefined && TERMINAL.has(save.phase);
}

/** Follows an instance's save until it ends, the instance disappears, or the wait times out. */
export async function followSnapshotSave(
  client: Limrun,
  resource: 'macos_instances' | 'windows_instances' | 'chrome_instances',
  instanceId: string,
  options: SnapshotSaveFollowOptions = {},
): Promise<SnapshotSaveFollowResult> {
  const timeoutMs = options.timeoutMs ?? 12 * 60 * 1000;
  const endpoint = path`/v1/${resource}/${instanceId}/snapshot`;
  const { state, gone } = await followPhaseStream<InstanceSnapshotSave>({
    url: client.buildURL(endpoint, undefined),
    auth: {
      // Resolved per connection, so federated and workload credentials refresh on reconnect.
      getHeaders: async () => (await client.buildRequest({ method: 'get', path: endpoint })).req.headers,
    },
    instanceId,
    eventName: 'snapshot',
    timeoutMs,
    signal: options.signal,
    onOpen: options.onOpen,
    onUpdate: options.onUpdate,
    transitionKey: ({ save }) => `${save?.phase ?? ''}/${save?.reason ?? ''}/${save?.message ?? ''}`,
    isTerminal: isSnapshotSaveTerminal,
    goneError: () => new SnapshotSaveGoneError(instanceId),
    timeoutError: (last) => new SnapshotSaveTimeoutError(timeoutMs, last),
    unreadableError: (err) => new Error(`Snapshot stream sent unreadable data: ${err}`),
  });
  return { snapshot: state, gone };
}
