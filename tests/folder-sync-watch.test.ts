import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { watchFolderTree } from '../src/folder-sync-watcher';
import { syncFolder, type FolderSyncOptions } from '@limrun/api/folder-sync';

type WireMeta = {
  files: { path: string; sha256: string }[];
  payloads: { kind: 'delta' | 'full'; path: string; length: number }[];
};

type CapturedRequest = { meta: WireMeta; payload: string };

describe('folder sync watch mode', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'folder-sync-watch-test-'));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  test('syncs a change made while the initial sync is still uploading', async () => {
    const file = path.join(tmpDir, 'app.txt');
    fs.writeFileSync(file, 'one');
    const requests: CapturedRequest[] = [];
    let releaseFirst!: () => void;
    const firstHeld = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    let firstReceived!: () => void;
    const firstReceivedPromise = new Promise<void>((resolve) => {
      firstReceived = resolve;
    });
    let secondReceived!: () => void;
    const secondReceivedPromise = new Promise<void>((resolve) => {
      secondReceived = resolve;
    });

    const server = http.createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
      req.on('end', () => {
        const body = Buffer.concat(chunks);
        const metaLength = body.readUInt32BE(0);
        const meta = JSON.parse(body.subarray(4, 4 + metaLength).toString('utf8')) as WireMeta;
        const payload = body.subarray(4 + metaLength).toString('utf8');
        requests.push({ meta, payload });
        res.setHeader('content-type', 'application/json');
        if (requests.length === 1) {
          firstReceived();
          void firstHeld.then(() => res.end(JSON.stringify({ ok: true })));
          return;
        }
        res.end(JSON.stringify({ ok: true }));
        secondReceived();
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address() as { port: number };

    const opts: FolderSyncOptions = {
      apiUrl: `http://127.0.0.1:${address.port}`,
      token: 'test-token',
      udid: 'test',
      basisCacheDir: path.join(tmpDir, 'cache'),
      install: false,
      launchMode: 'None',
      watch: true,
      log: () => {},
      ignoreFn: () => false,
      compression: 'identity',
    };

    const syncing = syncFolder(file, opts);
    await firstReceivedPromise;
    fs.writeFileSync(file, 'two');
    // Let the watcher's debounce fire while the initial request is in flight.
    await new Promise((resolve) => setTimeout(resolve, 700));
    releaseFirst();

    let first: Awaited<ReturnType<typeof syncFolder>> | undefined;
    let timeout: NodeJS.Timeout | undefined;
    try {
      first = await syncing;
      await Promise.race([
        secondReceivedPromise,
        new Promise((_, reject) => {
          timeout = setTimeout(() => reject(new Error('watch sync did not send the change')), 2000);
        }),
      ]);
      clearTimeout(timeout);
      expect(requests).toHaveLength(2);
      expect(requests[0]!.meta.files[0]!.sha256).not.toBe(requests[1]!.meta.files[0]!.sha256);
      expect(requests[1]!.meta.payloads).toEqual([
        expect.objectContaining({ kind: 'full', path: 'app.txt' }),
      ]);
      expect(requests[1]!.payload).toBe('two');
    } finally {
      clearTimeout(timeout);
      await first?.stopWatching?.();
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  test('logs a watcher error instead of ending the process', async () => {
    fs.writeFileSync(path.join(tmpDir, 'app.txt'), 'one');
    const watch = jest.spyOn(fs, 'watch');
    const log = jest.fn();
    try {
      const handle = await watchFolderTree({
        rootPath: tmpDir,
        log,
        ignoreFn: () => false,
        onChange: () => {},
      });
      const watcher = watch.mock.results[0]!.value as fs.FSWatcher;
      expect(() => watcher.emit('error', new Error('folder is gone'))).not.toThrow();
      expect(log).toHaveBeenCalledWith('error', expect.stringContaining('folder is gone'));
      handle.close();
    } finally {
      watch.mockRestore();
    }
  });
});
