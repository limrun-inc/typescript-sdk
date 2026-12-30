import { directInstanceHttpError } from './direct-instance-errors';
import { nodeProxyTransport } from './proxy-transport';
import { sleep } from './utils/sleep';
import { bearer, type TokenSource } from '../token-source';

/**
 * How to ask an instance's own daemon for its disk snapshot and follow the restore. gradlebuild,
 * limulator and limacvm serve the same pair: POST /snapshot takes the request and answers with
 * the status at once, and GET /snapshot answers with the status.
 */
export type DaemonSnapshotOptions<T> = {
  apiUrl: string;
  token: string | TokenSource;
  /** The body of POST /snapshot. It may hold the encryption key, so no error repeats it. */
  request: Record<string, unknown>;
  timeoutMs: number;
  /** Takes one status as the daemon reports it, and returns true once it is the last one needed. */
  onStatus: (status: T) => boolean;
  /**
   * The error for a 404 or 405 on POST /snapshot, which an image without snapshot requests answers:
   * one that serves only the status answers 405. A 404 on the status that follows is the daemon's
   * error instead, since the request was taken and a caller must not send it again another way.
   */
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
  const failed = async (response: Response, request: boolean): Promise<Error> => {
    if (request && (response.status === 404 || response.status === 405)) {
      await response.text().catch(() => undefined);
      return options.unavailableError();
    }
    // The body is the daemon's reason, which never repeats the encryption key.
    const text = (await response.text()).trim();
    if (response.status === 404) {
      // Not a NotFoundError: the instance took the request, so a caller must not take it for a gone
      // one and replace it.
      return Object.assign(new Error(`Disk snapshot status failed: 404${text ? ` ${text}` : ''}`), {
        status: 404,
        body: text,
      });
    }
    return directInstanceHttpError('Disk snapshot request', response.status, text, response.headers);
  };

  const answer = await nodeProxyTransport.fetch(url, {
    method: 'POST',
    headers: { Authorization: await bearer(options.token), 'Content-Type': 'application/json' },
    body: JSON.stringify(options.request),
  });
  if (!answer.ok) throw await failed(answer, true);
  if (take((await answer.json()) as T)) return last as T;

  for (;;) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) throw options.timeoutError(last);
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), remaining);
    try {
      // A restore runs for up to fifteen minutes, longer than fetch's default five-minute bound on a
      // body; the deadline bounds the stream instead.
      const response = await nodeProxyTransport.fetchLongRequest(url, {
        headers: { Authorization: await bearer(options.token), Accept: 'text/event-stream' },
        signal: abort.signal,
      });
      if (!response.ok) throw await failed(response, false);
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
 * true, which this returns too. It returns false when the stream ends or breaks first, so the
 * caller opens it again; an error from `onData` is the daemon's answer and is thrown.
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
      let chunk: Awaited<ReturnType<typeof reader.read>>;
      try {
        chunk = await reader.read();
      } catch {
        return false;
      }
      const { done, value } = chunk;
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
