import http from 'http';
import { AddressInfo } from 'net';
import { WebSocketServer, WebSocket } from 'ws';
import { LogStream } from '../src/log-stream';

describe('LogStream.stop() while connecting', () => {
  let server: http.Server;
  let wss: WebSocketServer;
  let url: string;
  let opened = 0;
  let live = 0;

  beforeEach(async () => {
    opened = 0;
    live = 0;
    server = http.createServer();
    wss = new WebSocketServer({ server });
    wss.on('connection', (socket: WebSocket) => {
      opened++;
      live++;
      socket.on('close', () => live--);
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    url = `ws://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterEach(async () => {
    wss.clients.forEach((c) => c.terminate());
    await new Promise<void>((resolve) => wss.close(() => server.close(() => resolve())));
  });

  const settle = () => new Promise((resolve) => setTimeout(resolve, 300));

  test('leaves no open server-side connection', async () => {
    const stream = new LogStream(url, { type: 'streamSyslog' }, 'streamSyslogTerminate', 'id');
    stream.on('error', () => {});
    stream.stop();
    await settle();
    expect(live).toBe(0);
  });

  test('does not raise an unhandled error without an error listener', async () => {
    const stream = new LogStream(url, { type: 'streamSyslog' }, 'streamSyslogTerminate', 'id');
    const closed = jest.fn();
    stream.on('close', closed);
    stream.stop();
    await settle();
    expect(closed).toHaveBeenCalledTimes(1);
    expect(live).toBe(0);
  });
});
