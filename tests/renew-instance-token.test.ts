import http from 'http';
import net from 'net';
import { once } from 'events';
import type { AddressInfo } from 'net';
import { WebSocketServer } from 'ws';
import { createInstanceClient } from '../src/instance-client';
import { openSignalingTransport } from '../src/internal/signaling-transport';
import { currentToken } from '../src/token-source';
import { startTcpTunnel } from '../src/tunnel';

const quiet = { debug: () => {}, info: () => {}, warn: () => {}, error: () => {} };
const reconnect = { reconnectDelay: 10, maxReconnectDelay: 20 };

/**
 * An instance that refuses every token but the current one with a 403, on signaling and on its
 * tunnels. Tunnels echo what they receive.
 */
class Instance {
  token = 'first';
  refused = 0;
  private wss = new WebSocketServer({ noServer: true });
  private server = http.createServer();

  constructor() {
    this.server.on('upgrade', (req, socket, head) => {
      const query = new URL(req.url!, 'http://instance').searchParams.get('token');
      const given = req.headers.authorization?.replace('Bearer ', '') ?? query;
      if (given !== this.token) {
        this.refused += 1;
        socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
        return;
      }
      this.wss.handleUpgrade(req, socket, head, (ws) => ws.on('message', (data) => ws.send(data)));
    });
  }

  async start(): Promise<string> {
    this.server.listen(0, '127.0.0.1');
    await once(this.server, 'listening');
    return `127.0.0.1:${(this.server.address() as AddressInfo).port}`;
  }

  /** Ends the current token's lifetime and drops every connection opened with it. */
  expireToken(): void {
    this.token = 'second';
    for (const ws of this.wss.clients) ws.terminate();
  }

  async stop(): Promise<void> {
    for (const ws of this.wss.clients) ws.terminate();
    await new Promise<void>((resolve) => this.server.close(() => resolve()));
  }
}

/** Resolves when a client or tunnel that has lost its connection is connected again. */
const reconnected = (connection: { onConnectionStateChange(cb: (state: string) => void): unknown }) =>
  new Promise<void>((resolve) =>
    connection.onConnectionStateChange((state) => state === 'connected' && resolve()),
  );

async function echo(socket: net.Socket, text: string): Promise<string> {
  socket.write(text);
  const [data] = await once(socket, 'data');
  return String(data);
}

describe('a token source that gives no token', () => {
  afterEach(() => jest.useRealTimers());

  test('fails with a plain error when it aborts, so event streams keep reconnecting', async () => {
    const aborted = Object.assign(new Error('aborted'), { name: 'AbortError' });
    await expect(currentToken(() => Promise.reject(aborted))).rejects.toMatchObject({ name: 'Error' });
  });

  test.each(['', 'second\n'])('fails when it returns %j, which no header can carry', async (bad) => {
    await expect(currentToken(() => bad)).rejects.toThrow('empty or malformed token');
  });

  test('fails when it never answers', async () => {
    jest.useFakeTimers();
    const failed = expect(currentToken(() => new Promise(() => {}))).rejects.toThrow('no answer');
    await jest.advanceTimersByTimeAsync(30_000);
    await failed;
  });
});

describe('a connection that drops after its token expired', () => {
  let instance: Instance;
  let host: string;
  let closers: Array<() => void>;

  beforeEach(async () => {
    instance = new Instance();
    host = await instance.start();
    closers = [];
  });

  afterEach(async () => {
    for (const close of closers) close();
    await instance.stop();
  });

  test('recovers on the Android client and on its ADB tunnel', async () => {
    const client = await createInstanceClient({
      apiUrl: `http://${host}`,
      adbUrl: `ws://${host}/adb`,
      token: async () => instance.token,
      adbPath: 'true',
      logLevel: 'none',
      ...reconnect,
    });
    closers.push(() => client.disconnect());
    const tunnel = await client.startAdbTunnel();
    closers.push(() => tunnel.close());
    const adb = net.connect(tunnel.address.port, '127.0.0.1');
    closers.push(() => adb.destroy());
    expect(await echo(adb, 'before')).toBe('before');

    const back = Promise.all([reconnected(client), reconnected(tunnel)]);
    instance.expireToken();
    await back;

    // The local adb connection is the same one, so adb never sees the drop.
    expect(await echo(adb, 'after')).toBe('after');
    expect(instance.refused).toBe(0);
  });

  test('recovers on the signaling connection of the other clients', async () => {
    const transport = await openSignalingTransport({
      apiUrl: `http://${host}`,
      token: () => instance.token,
      logger: quiet,
      ...reconnect,
    });
    closers.push(() => transport.disconnect());

    const back = reconnected(transport);
    instance.expireToken();
    await back;
    expect(instance.refused).toBe(0);
  });

  test.each(['android', 'signaling'] as const)(
    'recovers on the %s client when its token source fails like a refusal',
    async (kind) => {
      let failures = 0;
      const token = () => {
        if (failures > 0) {
          failures -= 1;
          throw new Error('Unexpected server response: 429');
        }
        return instance.token;
      };
      const options = { apiUrl: `http://${host}`, token, ...reconnect };
      const client =
        kind === 'android' ?
          await createInstanceClient({ ...options, logLevel: 'none' })
        : await openSignalingTransport({ ...options, logger: quiet });
      closers.push(() => client.disconnect());

      failures = 2;
      const back = reconnected(client);
      instance.expireToken();
      await back;
      expect(failures).toBe(0);
    },
  );

  test.each(['singleton', 'multiplexed'] as const)(
    'recovers on a %s tunnel whose token source fails at first',
    async (mode) => {
      let failures = 0;
      const token = async () => {
        if (failures > 0) {
          failures -= 1;
          // The text reads like a refused upgrade, which would be final.
          throw new Error('Unexpected server response: 429');
        }
        return instance.token;
      };
      const tunnel = await startTcpTunnel(`ws://${host}`, token, '127.0.0.1', 0, {
        mode,
        logLevel: 'none',
        ...reconnect,
      });
      closers.push(() => tunnel.close());
      const first = net.connect(tunnel.address.port, '127.0.0.1');
      closers.push(() => first.destroy());
      expect(await echo(first, 'before')).toBe('before');

      failures = 2;
      const back = reconnected(tunnel);
      instance.expireToken();
      await back;
      expect(failures).toBe(0);
      expect(tunnel.getConnectionState()).toBe('connected');
    },
  );

  test('stays closed when the instance refuses a fixed token', async () => {
    const client = await createInstanceClient({
      apiUrl: `http://${host}`,
      token: 'first',
      logLevel: 'none',
      ...reconnect,
    });
    closers.push(() => client.disconnect());
    const refused = new Promise<void>((resolve) => {
      client.onConnectionStateChange((state) => state === 'disconnected' && instance.refused && resolve());
    });
    instance.expireToken();
    await refused;
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(instance.refused).toBe(1);
  });
});
