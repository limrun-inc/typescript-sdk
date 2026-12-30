import fs from 'fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { once } from 'node:events';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WebSocketServer } from 'ws';
import { createInstanceClient, type InstanceClient } from '../src/instance-client';

describe('Android pushFile', () => {
  let server: Server;
  let signaling: WebSocketServer;
  let client: InstanceClient;

  beforeEach(async () => {
    server = createServer((req, res) => {
      if (req.method !== 'PUT') {
        res.writeHead(405);
        res.end();
        return;
      }
      const chunks: Buffer[] = [];
      req.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
      req.on('end', () => {
        if (req.url!.includes('refused')) {
          res.writeHead(500);
          res.end('disk full');
          return;
        }
        const destination = new URL(req.url!, 'http://localhost').searchParams.get('path') ?? 'upload.bin';
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ path: destination, size: Buffer.concat(chunks).length }));
      });
    });
    signaling = new WebSocketServer({ server, path: '/android/api/ws' });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const apiUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/android/api`;
    client = await createInstanceClient({ apiUrl, token: 'instance-token', logLevel: 'none' });
  });

  afterEach(async () => {
    client.disconnect();
    for (const socket of signaling.clients) socket.terminate();
    await new Promise<void>((resolve) => signaling.close(() => resolve()));
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  test('rejects a missing local file without opening an upload request', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'limrun-android-push-'));
    try {
      const missing = join(directory, 'missing.apk');
      await expect(client.pushFile(missing, 'remote.apk')).rejects.toMatchObject({ code: 'ENOENT' });
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  test('closes the local file when the upload is refused', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'limrun-android-push-'));
    const open = jest.spyOn(fs, 'createReadStream');
    try {
      const local = join(directory, 'app.txt');
      await writeFile(local, 'hello');
      await expect(client.pushFile(local, 'refused')).rejects.toThrow('500 disk full');
      expect(open.mock.results.map((result) => result.value.destroyed)).toEqual([true]);
    } finally {
      open.mockRestore();
      await rm(directory, { recursive: true, force: true });
    }
  });

  test('uploads a file to the requested destination', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'limrun-android-push-'));
    try {
      const local = join(directory, 'app.txt');
      await writeFile(local, 'hello');
      await expect(client.pushFile(local, 'remote/app.txt')).resolves.toBe('remote/app.txt');
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});
