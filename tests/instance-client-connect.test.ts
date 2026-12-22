import http from 'http';
import type { AddressInfo } from 'net';
import { WebSocketServer } from 'ws';
import { createInstanceClient } from '../src/instance-client';

/**
 * Serve the Android signaling path. `answer` decides each upgrade by attempt number:
 * an HTTP status refuses the handshake with it, undefined accepts it.
 */
async function withServer(
  answer: (attempt: number) => number | undefined,
  run: (apiUrl: string, attempts: () => number) => Promise<void>,
): Promise<void> {
  let attempts = 0;
  const wss = new WebSocketServer({ noServer: true });
  const server = http.createServer();
  server.on('upgrade', (req, socket, head) => {
    attempts += 1;
    const status = answer(attempts);
    if (status !== undefined) {
      socket.end(`HTTP/1.1 ${status} Refused\r\nConnection: close\r\n\r\n`);
      return;
    }
    wss.handleUpgrade(req, socket, head, () => {});
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  try {
    await run(`http://127.0.0.1:${(server.address() as AddressInfo).port}`, () => attempts);
  } finally {
    for (const client of wss.clients) client.terminate();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

const connect = (apiUrl: string) => createInstanceClient({ apiUrl, token: 't', logLevel: 'none' });

describe('Android instance client first connect', () => {
  test('rejects with the connect error when nothing is listening', async () => {
    const server = http.createServer();
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const port = (server.address() as AddressInfo).port;
    await new Promise<void>((resolve) => server.close(() => resolve()));

    await expect(connect(`http://127.0.0.1:${port}`)).rejects.toMatchObject({ code: 'ECONNREFUSED' });
  });

  test('rejects a refused handshake at once, without retrying', async () => {
    await withServer(
      () => 401,
      async (apiUrl, attempts) => {
        await expect(connect(apiUrl)).rejects.toThrow('Unexpected server response: 401');
        expect(attempts()).toBe(1);
      },
    );
  });

  test('retries a transient failure once, then rejects with it', async () => {
    await withServer(
      () => 503,
      async (apiUrl, attempts) => {
        await expect(connect(apiUrl)).rejects.toThrow('Unexpected server response: 503');
        expect(attempts()).toBe(2);
      },
    );
  });

  test('connects when the retry succeeds', async () => {
    await withServer(
      (attempt) => (attempt === 1 ? 503 : undefined),
      async (apiUrl, attempts) => {
        const client = await connect(apiUrl);
        try {
          expect(attempts()).toBe(2);
          expect(client.getConnectionState()).toBe('connected');
        } finally {
          client.disconnect();
        }
      },
    );
  });
});
