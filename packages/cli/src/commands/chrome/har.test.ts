import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Parser } from '@oclif/core';
import ChromeHar from './har';

type StreamHandlers = { onEvent: (event: unknown) => void; onError?: (err: Error) => void };

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

function setup(argv: string[]) {
  const start = deferred<string>();
  const stop = deferred<void>();
  let stream: StreamHandlers | undefined;
  const client = {
    startNetworkCapture: jest.fn(() => start.promise),
    streamNetworkCapture: jest.fn((handlers: StreamHandlers) => {
      stream = handlers;
      return () => {};
    }),
    stopNetworkCapture: jest.fn(() => stop.promise),
  };
  const command = Object.assign(Object.create(ChromeHar.prototype), {
    parse: () => Parser.parse(argv, { flags: ChromeHar.flags, args: {} } as never),
    setParsedFlags: jest.fn(),
    withAuth: async (run: () => Promise<void>) => run(),
    resolveChromeClient: async () => ({ client }),
    info: jest.fn(),
    warn: jest.fn(),
    error: (message: string) => {
      throw new Error(message);
    },
    outputEvent: jest.fn(),
  });
  return { command, client, start, stop, stream: () => stream };
}

const tick = () => new Promise((resolve) => setImmediate(resolve));

// A request the capture ended as it stopped, which the stream carries after the stop.
const lastRequest = {
  type: 'complete',
  sequence: 1,
  requestId: '1',
  data: {
    startedDateTime: '2026-12-21T09:00:00.000Z',
    time: 25,
    request: {
      method: 'GET',
      url: 'https://example.test/late',
      httpVersion: 'HTTP/2.0',
      headers: [],
      queryString: [],
      cookies: [],
      headersSize: -1,
      bodySize: 0,
    },
    response: {
      status: 200,
      statusText: 'OK',
      httpVersion: 'HTTP/2.0',
      headers: [],
      cookies: [],
      content: { size: 0, mimeType: '' },
      redirectURL: '',
      headersSize: -1,
      bodySize: 0,
    },
    cache: {},
    timings: { send: 0, wait: 0, receive: 0 },
    _limrun: {},
  },
};

describe('chrome har', () => {
  let exit: jest.SpyInstance;
  let stderr: jest.SpyInstance;
  let dir: string;
  beforeEach(() => {
    exit = jest.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
    stderr = jest.spyOn(process.stderr, 'write').mockImplementation(() => true);
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chrome-har-'));
  });
  afterEach(() => {
    exit.mockRestore();
    stderr.mockRestore();
    fs.rmSync(dir, { recursive: true, force: true });
    expect(process.listenerCount('SIGINT')).toBe(0);
  });

  test('a second Ctrl-C stops the capture and keeps the requests the stop ended', async () => {
    const har = path.join(dir, 'capture.har');
    const { command, client, start, stop, stream } = setup(['--har', har]);
    start.resolve('network-1');
    const running = command.run();
    while (!stream()) await tick();

    process.emit('SIGINT');
    process.emit('SIGINT');
    await tick();
    expect(client.stopNetworkCapture).toHaveBeenCalledTimes(1);
    expect(exit).not.toHaveBeenCalled();

    stop.resolve();
    await tick();
    stream()!.onEvent(lastRequest);
    stream()!.onError?.(new Error('the capture stopped'));
    while (exit.mock.calls.length === 0) await tick();
    expect(exit).toHaveBeenCalledWith(130);
    expect(stderr).toHaveBeenCalledWith('Stopped the network capture.\n');
    const entries = JSON.parse(fs.readFileSync(har, 'utf8')).log.entries;
    expect(entries.map((entry: { request: { url: string } }) => entry.request.url)).toEqual([
      'https://example.test/late',
    ]);

    await running;
    expect(client.stopNetworkCapture).toHaveBeenCalledTimes(1);
  });

  test('a second Ctrl-C while the capture starts stops it and leaves an earlier HAR alone', async () => {
    const har = path.join(dir, 'capture.har');
    fs.writeFileSync(har, 'an earlier capture');
    const { command, client, start, stop } = setup(['--har', har]);
    let finished = false;
    const running = command.run().finally(() => (finished = true));
    while (client.startNetworkCapture.mock.calls.length === 0) await tick();

    process.emit('SIGINT');
    process.emit('SIGINT');
    await tick();
    expect(client.stopNetworkCapture).not.toHaveBeenCalled();

    start.resolve('network-1');
    await tick();
    expect(client.stopNetworkCapture).toHaveBeenCalledTimes(1);
    // Ending the command disconnects the client, which would cut the stop off.
    expect(finished).toBe(false);
    stop.resolve();
    while (exit.mock.calls.length === 0) await tick();
    expect(exit).toHaveBeenCalledWith(130);
    expect(stderr).toHaveBeenCalledWith('Stopped the network capture.\n');
    expect(fs.readFileSync(har, 'utf8')).toBe('an earlier capture');

    await running;
    expect(client.stopNetworkCapture).toHaveBeenCalledTimes(1);
  });
});
