import { directInstanceHttpError } from './direct-instance-errors';
import { nodeProxyTransport } from './proxy-transport';
import { sleep } from './utils/sleep';

/**
 * How to ask an instance's own daemon for its disk snapshot and follow the restore. gradlebuild,
 * limulator and limacvm serve the same pair: POST /snapshot takes the request and answers with
 * the status at once, and GET /snapshot answers with the status.
 */
export type DaemonSnapshotOptions<T> = {
  apiUrl: string;
  token: string;
  /** The body of POST /snapshot. It may hold the encryption key, so no error repeats it. */
  request: Record<string, unknown>;
  timeoutMs: number;
  /** Takes one status as the daemon reports it, and returns true once it is the last one needed. */
  onStatus: (status: T) => boolean;
  /** The error for a 404, which an image without snapshot requests answers. */
  unavailableError: () => Error;
  timeoutError: (last: T | undefined) => Error;
};

/** How long to wait between reads of a daemon that answers JSON, and before reconnecting. */
const RETRY_MS = 1000;

/**
 * Sends the snapshot request, then follows the status until `onStatus` says it is done. A daemon
 * that streams answers GET /snapshot with `snapshot` events, one per change, as director's
 * snapshot stream does. One from before the stream answers a single JSON status, and is then
 * read again every second.
 */
export async function followDaemonSnapshot<T>(options: DaemonSnapshotOptions<T>): Promise<T> {
  const url = `${options.apiUrl}/snapshot`;
  const deadline = Date.now() + options.timeoutMs;
  let last: T | undefined;
  const take = (status: T): boolean => {
    last = status;
    return options.onStatus(status);
  };
  const failed = async (response: Response): Promise<Error> => {
    if (response.status === 404) {
      await response.text().catch(() => undefined);
      return options.unavailableError();
    }
    // The body is the daemon's reason, which never repeats the encryption key.
    return directInstanceHttpError(
      'Disk snapshot request',
      response.status,
      (await response.text()).trim(),
      response.headers,
    );
  };

  const answer = await nodeProxyTransport.fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${options.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(options.request),
  });
  if (!answer.ok) throw await failed(answer);
  if (take((await answer.json()) as T)) return last as T;

  for (;;) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) throw options.timeoutError(last);
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), remaining);
    try {
      const response = await nodeProxyTransport.fetch(url, {
        headers: { Authorization: `Bearer ${options.token}`, Accept: 'text/event-stream' },
        signal: abort.signal,
      });
      if (!response.ok) throw await failed(response);
      if (!(response.headers.get('content-type') ?? '').includes('text/event-stream')) {
        if (take((await response.json()) as T)) return last as T;
      } else if (await readEvents(response, (data) => take(JSON.parse(data) as T))) {
        abort.abort();
        return last as T;
      }
    } catch (error) {
      // The deadline cut the request or the stream; anything else is the daemon's answer.
      if (!abort.signal.aborted) throw error;
      throw options.timeoutError(last);
    } finally {
      clearTimeout(timer);
    }
    // A daemon that answered JSON is read again; a stream that ended is opened again.
    await sleep(Math.min(RETRY_MS, Math.max(deadline - Date.now(), 0)));
  }
}

/**
 * Reads `snapshot` events from a stream and hands each one's data to `onData` until it returns
 * true, which this returns too. It returns false when the stream ends first.
 */
async function readEvents(response: Response, onData: (data: string) => boolean): Promise<boolean> {
  if (!response.body) return false;
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffered = '';
  let event = '';
  let data: string[] = [];
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return false;
      buffered += decoder.decode(value, { stream: true });
      const lines = buffered.split(/\r\n|\r|\n/);
      // The last piece may be half a line; it waits for the rest.
      buffered = lines.pop() ?? '';
      for (const line of lines) {
        if (line === '') {
          const dispatched = event === 'snapshot' && data.length > 0 && onData(data.join('\n'));
          event = '';
          data = [];
          if (dispatched) return true;
        } else if (line.startsWith('event:')) {
          event = line.slice(6).trim();
        } else if (line.startsWith('data:')) {
          const value = line.slice(5);
          data.push(value.startsWith(' ') ? value.slice(1) : value);
        }
      }
    }
  } finally {
    reader.cancel().catch(() => undefined);
  }
}
