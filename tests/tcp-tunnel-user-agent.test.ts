import net from 'net';
import type { AddressInfo } from 'net';
import { WebSocketServer } from 'ws';
import { startTcpTunnel } from '../src/tunnel';
import { VERSION } from '../src/version';

describe('TCP tunnel User-Agent', () => {
  test('sends the caller prefix before the SDK User-Agent', async () => {
    const server = new WebSocketServer({ port: 0, host: '127.0.0.1' });
    await new Promise<void>((resolve) => server.once('listening', () => resolve()));
    const userAgent = new Promise<string | undefined>((resolve) =>
      server.once('connection', (_socket, request) => resolve(request.headers['user-agent'])),
    );
    const { port } = server.address() as AddressInfo;

    const tunnel = await startTcpTunnel(`ws://127.0.0.1:${port}/adb`, 'token', '127.0.0.1', 0, {
      userAgent: 'my-agent/1.0',
      logLevel: 'none',
    });
    const connected = new Promise<void>((resolve) =>
      tunnel.onConnectionStateChange((state) => state === 'connected' && resolve()),
    );
    const client = net.connect(tunnel.address.port, tunnel.address.address);
    try {
      await expect(userAgent).resolves.toBe(`my-agent/1.0 Limrun/JS ${VERSION}`);
      await connected;
    } finally {
      client.destroy();
      tunnel.close();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
