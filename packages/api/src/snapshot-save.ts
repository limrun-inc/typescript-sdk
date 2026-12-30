import type { Limrun } from './client';
import { followPhaseStream } from './internal/instance-phase-stream';
import { path } from './internal/utils/path';

/**
 * What a macOS or Windows instance does with its disk, or a Chrome instance with its browser
 * profile, when it terminates. `save` is absent until the instance is deleted, and stays absent
 * when nothing is saved.
 *
 * An iOS instance reports its simulator snapshot here too. Its save is `idle` while the instance
 * runs, `disabled` when nothing will be saved, and ends as `saved` where the others say `published`.
 */
export type InstanceSnapshotSave = {
  save?: {
    phase:
      | 'disabled'
      | 'idle'
      | 'requested'
      | 'quiescing'
      | 'archiving'
      | 'uploading'
      | 'published'
      | 'saved'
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
   * deleting the instance to see every step: a save can end within seconds.
   */
  onOpen?: () => void;
  /** How long to wait for the save to end. The server bounds a save at ten minutes. */
  timeoutMs?: number;
  signal?: AbortSignal;
};

export type SnapshotSaveFollowResult = {
  /** How the save ended, or the last state seen when `gone` is set. */
  snapshot: InstanceSnapshotSave;
  /** True if the instance disappeared without a recorded outcome, so how its save ended is unknown. */
  gone: boolean;
};

/** The instance was gone before the stream opened and has no recorded outcome. */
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

const TERMINAL = new Set(['published', 'saved', 'skipped', 'failed', 'timed_out']);

/** Whether nothing more will happen to the save. */
export function isSnapshotSaveTerminal({ save }: InstanceSnapshotSave): boolean {
  return save !== undefined && TERMINAL.has(save.phase);
}

/** Follows an instance's save until it ends, the instance disappears, or the wait times out. */
export async function followSnapshotSave(
  client: Limrun,
  resource: 'ios_instances' | 'macos_instances' | 'windows_instances' | 'chrome_instances',
  instanceId: string,
  options: SnapshotSaveFollowOptions = {},
): Promise<SnapshotSaveFollowResult> {
  const timeoutMs = options.timeoutMs ?? 12 * 60 * 1000;
  const deadline = Date.now() + timeoutMs;
  const endpoint = path`/v1/${resource}/${instanceId}/snapshot`;
  const followed = await followPhaseStream<InstanceSnapshotSave>({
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
  }).catch((error: unknown) => {
    if (error instanceof SnapshotSaveGoneError) return error;
    throw error;
  });
  if (!(followed instanceof SnapshotSaveGoneError) && !followed.gone) {
    return { snapshot: followed.state, gone: false };
  }
  // The save can end between two connections, and the instance keeps the outcome after it is gone.
  const recorded = await recordedSave(client, resource, instanceId, deadline, options.signal);
  if (recorded) {
    options.onUpdate?.(recorded);
    return { snapshot: recorded, gone: false };
  }
  if (followed instanceof SnapshotSaveGoneError) throw followed;
  return { snapshot: followed.state, gone: true };
}

/** How the save of a terminated instance ended, or undefined when nothing says by the deadline. */
async function recordedSave(
  client: Limrun,
  resource: string,
  instanceId: string,
  deadline: number,
  signal: AbortSignal | undefined,
): Promise<InstanceSnapshotSave | undefined> {
  const timeout = AbortSignal.timeout(Math.max(0, deadline - Date.now()));
  try {
    const { status } = await client.get<{
      status: { snapshot?: InstanceSnapshotSave; deviceState?: InstanceSnapshotSave };
    }>(path`/v1/${resource}/${instanceId}`, {
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
    const save = (status.deviceState ?? status.snapshot)?.save;
    return save && isSnapshotSaveTerminal({ save }) ? { save } : undefined;
  } catch (error) {
    if (signal?.aborted) throw error;
    return undefined;
  }
}
