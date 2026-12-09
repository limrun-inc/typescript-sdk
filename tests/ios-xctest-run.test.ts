import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const mockFetch = jest.fn();
const mockSyncFolder = jest.fn();

jest.mock('../src/internal/proxy-transport', () => ({
  nodeProxyTransport: {
    fetch: (...args: unknown[]) => mockFetch(...args),
    getWebSocketAgent: () => undefined,
  },
}));

jest.mock('../src/folder-sync', () => ({
  ...jest.requireActual('../src/folder-sync'),
  syncFolder: (...args: unknown[]) => mockSyncFolder(...args),
}));

jest.mock('ws', () => {
  const { EventEmitter } = require('events');

  class MockWebSocket extends EventEmitter {
    static CONNECTING = 0;
    static OPEN = 1;
    readyState = MockWebSocket.OPEN;

    constructor() {
      super();
      process.nextTick(() => this['emit']('open'));
    }

    send(data: string, callback?: (err?: Error) => void): void {
      const message = JSON.parse(data);
      if (message.type === 'deviceInfo') {
        process.nextTick(() =>
          this['emit'](
            'message',
            Buffer.from(
              JSON.stringify({
                type: 'deviceInfoResult',
                id: message.id,
                udid: 'test-udid',
                screenWidth: 390,
                screenHeight: 844,
                model: 'iPhone 16 Pro',
              }),
            ),
          ),
        );
      }
      callback?.();
    }

    ping(): void {}

    close(): void {
      this.readyState = 3;
      this['emit']('close');
    }
  }

  return { WebSocket: MockWebSocket };
});

function streamOf(...chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
}

async function collect<T>(iterable: AsyncIterable<T>): Promise<T[]> {
  const out: T[] = [];
  for await (const item of iterable) out.push(item);
  return out;
}

const caseEvent = {
  type: 'case',
  testClass: 'AppTests.LoginTests',
  method: 'testLogin',
  passed: true,
  durationMs: 12,
};
const summaryEvent = { type: 'summary', passed: 1, failed: 0, planFinished: true };

describe('readNdjsonLines', () => {
  it('joins lines split across chunks and skips keepalive blank lines', async () => {
    const { readNdjsonLines } = await import('../src/internal/xctest-run');
    const lines = await collect(readNdjsonLines(streamOf('{"a":', '1}\n\n', '\n{"b":2}\r\n{"c"', ':3}')));
    expect(lines).toEqual(['{"a":1}', '{"b":2}', '{"c":3}']);
  });
});

describe('runXctest', () => {
  beforeEach(() => {
    mockFetch.mockReset();
    mockSyncFolder.mockReset();
  });

  it('posts the request and yields case and summary events', async () => {
    mockFetch.mockResolvedValue(
      new Response(
        streamOf(
          `${JSON.stringify(caseEvent)}\n\n`,
          `${JSON.stringify({ type: 'resultBundle', name: 'r.zip', sizeBytes: 1 })}\n`,
          `${JSON.stringify(summaryEvent)}\n`,
        ),
        { status: 200 },
      ),
    );
    const { runXctestStream } = await import('../src/internal/xctest-run');
    const events = await collect(
      runXctestStream('https://example.test/api/', 'token', {
        root: 'xctest-abc',
        xctestrun: 'App.xctestrun',
        onlyTesting: ['AppTests/LoginTests'],
        skipTesting: [],
      }),
    );
    expect(events).toEqual([caseEvent, summaryEvent]);
    const [url, init] = mockFetch.mock.calls[0]!;
    expect(url).toBe('https://example.test/api/xctest/run');
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe('Bearer token');
    expect(JSON.parse(init.body)).toEqual({
      root: 'xctest-abc',
      xctestrun: 'App.xctestrun',
      onlyTesting: ['AppTests/LoginTests'],
    });
  });

  it('reports a refused run with the server reason, and a missing route as unsupported', async () => {
    const { runXctestStream } = await import('../src/internal/xctest-run');
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ message: 'A test run is already in progress' }), { status: 409 }),
    );
    await expect(collect(runXctestStream('https://example.test', 't', { root: 'r' }))).rejects.toThrow(
      'xctest run failed: 409 A test run is already in progress',
    );
    mockFetch.mockResolvedValueOnce(new Response('not found', { status: 404 }));
    await expect(collect(runXctestStream('https://example.test', 't', { root: 'r' }))).rejects.toThrow(
      'does not support running test products',
    );
  });

  it('refuses onlyTesting together with skipTesting before calling the instance', async () => {
    const { runXctestStream } = await import('../src/internal/xctest-run');
    await expect(
      collect(
        runXctestStream('https://example.test', 't', { root: 'r', onlyTesting: ['A'], skipTesting: ['B'] }),
      ),
    ).rejects.toThrow('cannot be combined');
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('syncs test products without installing, under a root stable for the folder', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'limrun-xctest-products-'));
    try {
      mockSyncFolder.mockResolvedValue({ bytesSent: 42 });
      const { createInstanceClient } = await import('../src/ios-client');
      const client = await createInstanceClient({
        apiUrl: 'https://example.test/v1/ios_123/api',
        token: 'token',
        logLevel: 'none',
      });
      const first = await client.syncTestProducts(dir);
      const second = await client.syncTestProducts(dir);
      client.disconnect();

      expect(first).toEqual({ root: second.root, bytesSent: 42 });
      expect(first.root).toMatch(/^xctest-[0-9a-f]{12}$/);
      const [syncedPath, options] = mockSyncFolder.mock.calls[0]!;
      expect(syncedPath).toBe(dir);
      expect(options).toMatchObject({
        apiUrl: 'https://example.test/v1/ios_123/api',
        token: 'token',
        rootName: first.root,
        install: false,
        watch: false,
      });
      await expect(client.syncTestProducts(join(dir, 'missing'))).rejects.toThrow('must be a folder');
    } finally {
      await rm(dir, { recursive: true });
    }
  });
});
