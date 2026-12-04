import { createServer } from 'node:http';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { WebSocketServer } from 'ws';
import { createInstanceClient as createAndroidClient } from '../src/instance-client';
import { createInstanceClient as createIosClient } from '../src/ios-client';

describe.each(['android', 'ios'] as const)('%s asset name installation', (platform) => {
  test('sends names directly, preserves URL installs, and reports denied reads', async () => {
    const server = createServer((_req, res) => {
      res.writeHead(500);
      res.end();
    });
    const requests: Record<string, any>[] = [];
    const signaling = new WebSocketServer({
      server,
      path: platform === 'ios' ? '/api/signaling' : '/api/ws',
    });
    signaling.on('connection', (socket) =>
      socket.on('message', (data) => {
        const message = JSON.parse(data.toString());
        if (message.type === 'deviceInfo') {
          socket.send(JSON.stringify({ type: 'deviceInfoResult', id: message.id, udid: 'simulator' }));
        }
        if (message.type !== 'appInstallation') return;
        requests.push(message);
        const denied = message.assetName === 'denied.apk';
        socket.send(
          JSON.stringify({
            type: platform === 'ios' ? 'appInstallationResult' : 'appInstallation',
            id: message.id,
            url: message.url,
            assetName: message.assetName,
            result: denied ? 'failure' : 'success',
            bundleId: 'com.example.app',
            packageName: 'com.example.app',
            ...(denied && { error: 'asset read denied', message: 'asset read denied' }),
          }),
        );
      }),
    );
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const apiUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
    const client = await (platform === 'ios' ? createIosClient : createAndroidClient)({
      apiUrl,
      token: 'instance-token',
      logLevel: 'none',
    });
    try {
      await client.installAppByName('team/app:prod+版本.zip');
      const installed = await client.installApp('https://storage.example/app.zip', { md5: 'abc' });
      await expect(client.installApp({ assetName: 'denied.apk' })).rejects.toThrow('asset read denied');
      expect(requests[0]).toMatchObject({ assetName: 'team/app:prod+版本.zip' });
      expect(requests[0]).not.toHaveProperty('url');
      expect(requests[1]).not.toHaveProperty('assetName');
      if (platform === 'android') {
        expect(requests[0]).not.toHaveProperty('urls');
        expect(requests[1]).toMatchObject({ urls: ['https://storage.example/app.zip'], md5List: ['abc'] });
        expect(installed).toEqual({ packageName: 'com.example.app' });
      } else {
        expect(requests[1]).toMatchObject({ url: 'https://storage.example/app.zip', md5: 'abc' });
      }
    } finally {
      client.disconnect();
      for (const socket of signaling.clients) socket.terminate();
      await new Promise<void>((resolve) => signaling.close(() => resolve()));
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});

test.each([{ assetName: 'same.apk' }, 'https://storage.example/same.apk'])(
  'Android correlates concurrent installs of %p by request ID',
  async (source) => {
    const server = createServer();
    const signaling = new WebSocketServer({ server, path: '/api/ws' });
    signaling.on('connection', (socket) => {
      const installs: Array<{ id: string }> = [];
      socket.on('message', (data) => {
        const message = JSON.parse(data.toString());
        if (message.type !== 'appInstallation') return;
        installs.push(message);
        if (installs.length !== 2) return;
        socket.send(
          JSON.stringify({
            id: installs[1]!.id,
            type: 'appInstallation',
            result: 'success',
            packageName: 'com.example.app',
          }),
        );
        socket.send(
          JSON.stringify({
            id: installs[0]!.id,
            type: 'appInstallation',
            result: 'failure',
            message: 'first failed',
          }),
        );
      });
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const client = await createAndroidClient({
      apiUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`,
      token: 'instance-token',
      logLevel: 'none',
    });
    try {
      const first = client.installApp(source, { timeoutMs: 1000 });
      const second = client.installApp(source, { timeoutMs: 1000 });
      const results = await Promise.allSettled([first, second]);
      expect(results[0]).toMatchObject({ status: 'rejected', reason: new Error('first failed') });
      expect(results[1]).toMatchObject({ status: 'fulfilled' });
    } finally {
      client.disconnect();
      for (const socket of signaling.clients) socket.terminate();
      await new Promise<void>((resolve) => signaling.close(() => resolve()));
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  },
);

test('Android never settles a retry with the late reply of a timed-out install', async () => {
  const server = createServer();
  const signaling = new WebSocketServer({ server, path: '/api/ws' });
  const installs: Array<{ id: string }> = [];
  signaling.on('connection', (socket) =>
    socket.on('message', (data) => {
      const message = JSON.parse(data.toString());
      if (message.type !== 'appInstallation') return;
      installs.push(message);
      if (installs.length !== 2) return;
      socket.send(
        JSON.stringify({
          id: installs[0]!.id,
          type: 'appInstallation',
          result: 'success',
          packageName: 'com.example.app',
        }),
      );
      socket.send(
        JSON.stringify({
          id: installs[1]!.id,
          type: 'appInstallation',
          result: 'failure',
          message: 'retry failed',
        }),
      );
    }),
  );
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const client = await createAndroidClient({
    apiUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`,
    token: 'instance-token',
    logLevel: 'none',
  });
  try {
    const url = 'https://storage.example/same.apk';
    await expect(client.installApp(url, { timeoutMs: 30 })).rejects.toThrow('timed out');
    await expect(client.installApp(url, { timeoutMs: 1000 })).rejects.toThrow('retry failed');
    expect(installs[0]!.id).not.toBe(installs[1]!.id);
  } finally {
    client.disconnect();
    for (const socket of signaling.clients) socket.terminate();
    await new Promise<void>((resolve) => signaling.close(() => resolve()));
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
