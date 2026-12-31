import { EventEmitter } from 'events';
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

  test('does not send the same files again for a change made before the watch began', async () => {
    const file = path.join(tmpDir, 'app.txt');
    fs.writeFileSync(file, 'one');
    let requests = 0;
    const server = http.createServer((req, res) => {
      requests++;
      req.resume();
      req.on('end', () => {
        // The event macOS reports late, made certain on every platform.
        fs.utimesSync(file, new Date(), new Date());
        res.setHeader('content-type', 'application/json');
        setTimeout(() => res.end(JSON.stringify({ ok: true })), 300);
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const log = jest.fn();
    const result = await syncFolder(file, {
      apiUrl: `http://127.0.0.1:${(server.address() as { port: number }).port}`,
      token: 'test-token',
      udid: 'test',
      basisCacheDir: path.join(tmpDir, 'cache'),
      install: false,
      launchMode: 'None',
      watch: true,
      log,
      ignoreFn: () => false,
    });
    try {
      const deadline = Date.now() + 4000;
      while (!log.mock.calls.some(([, message]) => message.includes('sync skipped'))) {
        if (Date.now() > deadline) throw new Error('the repeated sync was not skipped');
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      expect(requests).toBe(1);
    } finally {
      await result.stopWatching?.();
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  test('sends the same files again when the first attempt fails', async () => {
    const folder = path.join(tmpDir, 'app');
    const cache = path.join(tmpDir, 'cache');
    for (const dir of [folder, cache]) {
      fs.mkdirSync(dir);
      fs.writeFileSync(path.join(dir, 'app.txt'), 'one');
    }
    let requests = 0;
    const server = http.createServer((req, res) => {
      const first = ++requests === 1;
      req.resume();
      req.on('end', () => {
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify(first ? { ok: false, needFull: ['app.txt'] } : { ok: true }));
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    // An editor that saves by replacing the file leaves it missing for a moment.
    const copyFile = jest
      .spyOn(fs.promises, 'copyFile')
      .mockRejectedValueOnce(Object.assign(new Error('file is missing'), { code: 'ENOENT' }));
    let result: Awaited<ReturnType<typeof syncFolder>> | undefined;
    try {
      result = await syncFolder(folder, {
        apiUrl: `http://127.0.0.1:${(server.address() as { port: number }).port}`,
        token: 'test-token',
        udid: 'test',
        basisCacheDir: cache,
        install: false,
        launchMode: 'None',
        watch: true,
        log: () => {},
        ignoreFn: () => false,
      });
      expect(requests).toBe(2);
    } finally {
      copyFile.mockRestore();
      await result?.stopWatching?.();
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  test('stops watching when the initial sync fails', async () => {
    fs.writeFileSync(path.join(tmpDir, 'app.txt'), 'one');
    const server = http.createServer((req, res) => {
      req.resume();
      req.on('end', () => {
        res.statusCode = 500;
        res.end('disk full');
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const watch = jest.spyOn(fs, 'watch');
    try {
      const syncing = syncFolder(tmpDir, {
        apiUrl: `http://127.0.0.1:${(server.address() as { port: number }).port}`,
        token: 'test-token',
        udid: 'test',
        basisCacheDir: path.join(os.tmpdir(), `${path.basename(tmpDir)}-cache`),
        install: false,
        launchMode: 'None',
        watch: true,
        log: () => {},
        ignoreFn: () => false,
      });
      const closed = new Promise<void>((resolve) => {
        const timer = setInterval(() => {
          const watcher = watch.mock.results[0]?.value as fs.FSWatcher | undefined;
          if (!watcher) return;
          clearInterval(timer);
          watcher.once('close', () => resolve());
        }, 1);
      });
      await expect(syncing).rejects.toThrow('disk full');
      await closed;
    } finally {
      watch.mockRestore();
      fs.rmSync(path.join(os.tmpdir(), `${path.basename(tmpDir)}-cache`), { recursive: true, force: true });
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  test('logs a watcher error instead of ending the process', async () => {
    // Not a real watcher: Node 20.9 on Linux throws outside the test when a folder is deleted
    // right after its watch starts.
    const watcher = Object.assign(new EventEmitter(), { close: () => {} });
    const watch = jest.spyOn(fs, 'watch').mockReturnValue(watcher as unknown as fs.FSWatcher);
    const log = jest.fn();
    try {
      await watchFolderTree({
        rootPath: tmpDir,
        log,
        ignoreFn: () => false,
        onChange: () => {},
      });
      expect(() => watcher.emit('error', new Error('folder is gone'))).not.toThrow();
      expect(log).toHaveBeenCalledWith('error', expect.stringContaining('folder is gone'));
    } finally {
      watch.mockRestore();
    }
  });
});
