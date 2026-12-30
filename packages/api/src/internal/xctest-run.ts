import type { XctestCaseEvent, XctestSummaryEvent } from '../exec-client';
import { nodeProxyTransport } from './proxy-transport';
import { directInstanceErrorReason } from './direct-instance-errors';
import { bearer, type TokenSource } from '../token-source';

/** What `POST /xctest/run` runs: a products tree synced to the simulator earlier. */
export type RunXctestRequest = {
  /** Name of the synced folder that holds the `xcodebuild build-for-testing` products. */
  root: string;
  /**
   * Filename of the `.xctestrun` to run, relative to `root`. Pass it when the tree may hold
   * several; without it the first one found is used.
   */
  xctestrun?: string;
  /** Run only these tests, in xcodebuild's `-only-testing` format: `Target[/Class[/method]]`. */
  onlyTesting?: string[];
  /** Skip these tests, in xcodebuild's `-skip-testing` format. Cannot be combined with onlyTesting. */
  skipTesting?: string[];
};

/** One event of a test run: a finished case, or the summary that ends a complete run. */
export type IosXctestEvent = XctestCaseEvent | XctestSummaryEvent;

/**
 * Starts a test run and yields its events as they arrive. The stream ends after the summary; a
 * stream that ends without one means the run died. Aborting `signal` stops reading, which also
 * cancels the run on the simulator.
 */
export async function* runXctestStream(
  apiUrl: string,
  token: string | TokenSource,
  request: RunXctestRequest,
  signal?: AbortSignal,
): AsyncGenerator<IosXctestEvent> {
  if (!request.root) throw new Error('runXctest needs the root of synced test products');
  if (request.onlyTesting?.length && request.skipTesting?.length) {
    throw new Error('onlyTesting and skipTesting cannot be combined');
  }
  const body: RunXctestRequest = { root: request.root };
  if (request.xctestrun) body.xctestrun = request.xctestrun;
  if (request.onlyTesting?.length) body.onlyTesting = request.onlyTesting;
  if (request.skipTesting?.length) body.skipTesting = request.skipTesting;
  const response = await nodeProxyTransport.fetch(`${apiUrl.replace(/\/+$/, '')}/xctest/run`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/x-ndjson',
      Authorization: await bearer(token),
    },
    body: JSON.stringify(body),
    ...(signal ? { signal } : {}),
  } as any);
  if (!response.ok || !response.body) {
    const text = await response.text();
    // A 404 here means the simulator predates test runs, not that the instance is gone.
    const reason =
      response.status === 404 ?
        'this simulator does not support running test products yet'
      : directInstanceErrorReason(text);
    throw Object.assign(new Error(`xctest run failed: ${response.status} ${reason}`.trim()), {
      status: response.status,
      body: text,
    });
  }
  for await (const line of readNdjsonLines(response.body)) {
    let event: { type?: unknown };
    try {
      event = JSON.parse(line) as { type?: unknown };
    } catch {
      throw new Error(`xctest run sent an unreadable event: ${line}`);
    }
    // Other frame types, such as a result bundle the request did not ask for, are not events here.
    if (event.type === 'case' || event.type === 'summary') yield event as IosXctestEvent;
  }
}

/** Yields the non-blank lines of a newline-delimited body; blank lines are keepalives. */
export async function* readNdjsonLines(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const decoder = new TextDecoder();
  let buffer = '';
  const reader = body.getReader();
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let newline: number;
      while ((newline = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, newline).trim();
        buffer = buffer.slice(newline + 1);
        if (line) yield line;
      }
    }
    const rest = (buffer + decoder.decode()).trim();
    if (rest) yield rest;
  } finally {
    // Cancelling, not just releasing, closes the connection when the caller stops early.
    await reader.cancel().catch(() => {});
  }
}
