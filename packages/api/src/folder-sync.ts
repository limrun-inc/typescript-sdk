import fs from 'fs';
import path from 'path';
import os from 'os';
import crypto from 'crypto';
import { watchFolderTree } from './folder-sync-watcher';
import { type IgnoreFn } from './folder-sync-ignore';
import { Readable } from 'stream';
import { once } from 'events';
import * as zlib from 'zlib';
import { nodeProxyTransport } from './internal/proxy-transport';
import { directInstanceHttpError } from './internal/direct-instance-errors';
import { bearer, type TokenSource } from './token-source';

// =============================================================================
// Folder Sync (HTTP batch)
// =============================================================================

/** Controls launching after installation. `None` installs without starting the app. */
export type SyncLaunchMode = 'None' | 'ForegroundIfRunning' | 'RelaunchIfRunning';

export type FolderSyncOptions = {
  apiUrl: string;
  token: string | TokenSource;
  udid: string; // used only for local cache scoping
  /**
   * Directory for the client-side folder-sync cache.
   * Used to store the last-synced “basis” copies of files (and related sync metadata) so we can compute xdelta patches
   * on subsequent syncs without re-downloading server state.
   *
   * Defaults to a temporary directory under the OS temp directory.
   */
  basisCacheDir: string;
  install: boolean;
  launchMode: SyncLaunchMode;
  /** If true, watch the folder and re-sync on any changes (debounced, single-flight). */
  watch: boolean;
  /** Controls logging verbosity */
  log: (level: 'debug' | 'info' | 'warn' | 'error', msg: string) => void;
  /**
   * Predicate for ignoring files and directories during sync.
   * Called with the relative path from localFolderPath (using forward slashes).
   * For directories, the path ends with '/'.
   * Return true to ignore, false to keep.
   *
   * @example
   * // Ignore build folder
   * ignoreFn: (path) => path.startsWith('build/')
   *
   * @example
   * // Ignore anything outside src/ and JSON files
   * ignoreFn: (path) => !(path.startsWith('src/') || path.endsWith('.json'))
   */
  ignoreFn: IgnoreFn;
  /**
   * Sync symlinks as symlinks (relative, in-root targets only). Off by
   * default: only the limbuild workspace sync understands link entries;
   * the limulator app-install sync keeps the historical skip behavior.
   */
  syncSymlinks?: boolean;
  /**
   * Extra files to sync into limbuild. These are included
   * in every sync pass but are not watched directly.
   */
  additionalFiles?: AdditionalFileSyncEntry[];
  /** Force transport content encoding. Android APK sync uses identity because APKs are already compressed. */
  compression?: 'zstd' | 'gzip' | 'identity';
  /** Folder the files sync into on the instance. Defaults to the local folder's name. */
  rootName?: string;
  /** Endpoint the batches post to. Defaults to `${apiUrl}/sync`. */
  url?: string;
  /**
   * Called after every successful sync: the one-shot sync, the initial sync
   * in watch mode, and each watch-triggered re-sync.
   */
  onSyncComplete?: (result: SyncCompleteEvent) => void;
};

export type SyncCompleteEvent = {
  bytesSent: number;
  durationMs: number;
  installedAppPath?: string;
  installedBundleId?: string;
};

export type SyncFolderResult = {
  installedAppPath?: string;
  installedBundleId?: string;
  /**
   * Number of bytes transmitted to the server for this sync (full uploads plus
   * delta patches, before transport compression). In watch mode, this reflects
   * the initial sync only.
   */
  bytesSent?: number;
  /** Present only when watch=true; call to stop watching. */
  stopWatching?: () => Promise<void>;
};

export type AdditionalFileSyncEntry = { localPath: string; remotePath: string };

type FileEntry = {
  path: string;
  size: number;
  sha256: string;
  absPath: string;
  mode: number;
  /**
   * Symlink target (literal readlink output, forward slashes). Non-empty
   * marks a symlink entry: the target string is the content (sha256/size
   * describe it) and the entry never carries a payload.
   */
  linkTarget?: string;
};

type FolderSyncHttpPayload = {
  kind: 'delta' | 'full';
  path: string;
  /** Required for delta. Must match server's current sha for this path. */
  basisSha256?: string;
  /** Expected target sha after apply (also must match manifest's sha for path). */
  targetSha256: string;
  /** Number of bytes that will follow for this payload in the request body. */
  length: number;
};
type FolderSyncHttpMeta = {
  id: string;
  rootName: string;
  install?: boolean;
  launchMode?: SyncLaunchMode;
  files: { path: string; size: number; sha256: string; mode?: number; link?: string }[];
  payloads: FolderSyncHttpPayload[];
};
type FolderSyncHttpResponse = {
  ok: boolean;
  needFull?: string[];
  // Timing fields
  syncDurationMs?: number;
  installDurationMs?: number; // limulator only
  // Install result fields (limulator only)
  installedAppPath?: string;
  bundleId?: string;
  error?: string;
};

/** Full uploads at or above this size get an info-level notice so "sync is
 * stuck" turns into "a GB-scale file is being uploaded". */
const LARGE_UPLOAD_NOTICE_BYTES = 64 * 1024 * 1024;

const noopLogger = (_level: 'debug' | 'info' | 'warn' | 'error', _msg: string) => {
  // Intentionally empty: callers (e.g. ios-client.ts) should provide their own logger
  // to control verbosity and integrate with the SDK's logging setup.
};

function nowMs(): number {
  return Date.now();
}

function fmtMs(ms: number): string {
  if (ms < 1000) return `${ms.toFixed(0)}ms`;
  return `${(ms / 1000).toFixed(2)}s`;
}

function fmtBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes}B`;
  const kib = bytes / 1024;
  if (kib < 1024) return `${kib.toFixed(1)}KiB`;
  const mib = kib / 1024;
  if (mib < 1024) return `${mib.toFixed(1)}MiB`;
  const gib = mib / 1024;
  return `${gib.toFixed(2)}GiB`;
}

function genId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function isENOENT(err: unknown): boolean {
  const e = err as { code?: string; cause?: { code?: string } };
  return e?.code === 'ENOENT' || e?.cause?.code === 'ENOENT';
}

function concurrencyLimit(): number {
  // min(4, max(1, cpuCount-1))
  const cpu = os.cpus()?.length ?? 1;
  return Math.min(4, Math.max(1, cpu - 1));
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let idx = 0;
  const workers = new Array(Math.min(limit, items.length)).fill(0).map(async () => {
    while (true) {
      const my = idx++;
      if (my >= items.length) return;
      const item = items[my]!;
      results[my] = await fn(item);
    }
  });
  // All writers must finish before the enclosing sync removes its staging directory.
  for (const result of await Promise.allSettled(workers)) {
    if (result.status === 'rejected') throw result.reason;
  }
  return results;
}

function folderSyncHttpUrl(apiUrl: string): string {
  return `${apiUrl}/sync`;
}

function u32be(n: number): Buffer {
  const b = Buffer.allocUnsafe(4);
  b.writeUInt32BE(n >>> 0, 0);
  return b;
}

async function httpFolderSyncBatch(
  opts: FolderSyncOptions,
  meta: FolderSyncHttpMeta,
  payloadFiles: { filePath: string }[],
  compression: 'zstd' | 'gzip' | 'identity',
): Promise<FolderSyncHttpResponse> {
  const url = opts.url ?? folderSyncHttpUrl(opts.apiUrl);
  const headers: Record<string, string> = {
    // OpenAPI route expects application/octet-stream.
    'Content-Type': 'application/octet-stream',
    Authorization: await bearer(opts.token),
  };

  const metaBytes = Buffer.from(JSON.stringify(meta), 'utf-8');
  const head = Buffer.concat([u32be(metaBytes.length), metaBytes]);

  async function* gen(): AsyncGenerator<Buffer> {
    yield head;
    for (const [index, p] of payloadFiles.entries()) {
      const descriptor = meta.payloads[index]!;
      const fd = await fs.promises.open(p.filePath, 'r');
      try {
        let offset = 0;
        while (offset < descriptor.length) {
          const len = Math.min(256 * 1024, descriptor.length - offset);
          const buf = Buffer.allocUnsafe(len);
          const { bytesRead } = await fd.read(buf, 0, len, offset);
          if (bytesRead === 0) throw new Error(`incomplete staged payload for ${descriptor.path}`);
          offset += bytesRead;
          yield buf.subarray(0, bytesRead);
        }
      } finally {
        await fd.close();
      }
    }
  }

  const sourceStream = Readable.from(gen());
  let bodyStream: Readable | NodeJS.ReadWriteStream;
  if (compression === 'zstd') {
    const createZstd = (zlib as any).createZstdCompress as
      | ((opts?: { level?: number }) => NodeJS.ReadWriteStream)
      | undefined;
    if (!createZstd) {
      throw new Error('zstd compression not available in this Node.js version');
    }
    bodyStream = sourceStream.pipe(createZstd({ level: 3 }));
    headers['Content-Encoding'] = 'zstd';
  } else if (compression === 'gzip') {
    const createGzip = zlib.createGzip as ((opts?: zlib.ZlibOptions) => NodeJS.ReadWriteStream) | undefined;
    if (!createGzip) {
      throw new Error('gzip compression not available in this Node.js version');
    }
    bodyStream = sourceStream.pipe(createGzip({ level: 6 }));
    headers['Content-Encoding'] = 'gzip';
  } else {
    bodyStream = sourceStream;
  }
  const controller = new AbortController();
  let streamError: unknown;
  const onStreamError = (err: unknown) => {
    streamError = err;
    controller.abort();
  };
  sourceStream.on('error', onStreamError);
  bodyStream.on('error', onStreamError);
  const res = await nodeProxyTransport
    .fetch(url, {
      method: 'POST',
      headers,
      body: bodyStream as any,
      duplex: 'half' as any,
      signal: controller.signal,
    } as any)
    .catch((err) => {
      if (streamError) {
        throw streamError;
      }
      throw err;
    });
  const text = await res.text();
  if (!res.ok) {
    throw directInstanceHttpError('folder-sync http', res.status, text, res.headers);
  }
  return JSON.parse(text) as FolderSyncHttpResponse;
}
async function sha256FileHex(filePath: string): Promise<string> {
  return await new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

/**
 * Validates a symlink's readlink target at sync time: it must be relative,
 * backslash-free, and lexically resolve inside the sync root when joined
 * with the link's directory (the daemon enforces the same policy on apply,
 * so failing here is the same failure with a better message).
 */
function validateSymlinkTarget(rel: string, target: string): void {
  if (target.includes('\\')) {
    throw new Error(
      `symlink ${rel} -> ${target} target contains a backslash, which the daemon rejects; ` +
        'remove the link or pass --ignore to skip it',
    );
  }
  const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(rel), target));
  if (resolved === '.' || resolved === '..' || resolved.startsWith('../')) {
    throw new Error(
      `symlink ${rel} -> ${target} points outside the sync root; ` +
        'run the sync from the repo root that contains the target, remove the link, ' +
        'or pass --ignore to skip it',
    );
  }
}

async function walkFiles(
  root: string,
  ignoreFn: IgnoreFn,
  syncSymlinks: boolean,
  log?: FolderSyncOptions['log'],
): Promise<FileEntry[]> {
  const rootResolved = path.resolve(root);
  const rootStat = await fs.promises.stat(rootResolved);
  if (rootStat.isFile()) {
    const rel = path.basename(rootResolved);
    if (ignoreFn(rel)) {
      return [];
    }
    return [
      {
        path: rel,
        size: rootStat.size,
        sha256: await sha256FileHex(rootResolved),
        absPath: rootResolved,
        mode: rootStat.mode & 0o7777,
      },
    ];
  }

  const out: FileEntry[] = [];
  const stack: string[] = [rootResolved];
  while (stack.length) {
    const dir = stack.pop()!;
    const entries = await fs.promises.readdir(dir, { withFileTypes: true });
    for (const ent of entries) {
      const abs = path.join(dir, ent.name);
      const rel = path.relative(rootResolved, abs).split(path.sep).join('/');

      if (ent.isDirectory()) {
        // For directories, check with trailing slash
        const relDir = rel + '/';
        // Check custom ignores (directories have trailing slash)
        if (ignoreFn(relDir)) continue;
        stack.push(abs);
        continue;
      }
      if (ent.isSymbolicLink()) {
        if (!syncSymlinks) continue;
        // Symlinks ship as link entries with the literal target: a
        // symlinked directory arrives here too and is sent as a link, not
        // traversed (git semantics). The target string is the content.
        // Probe both forms: a symlink named e.g. `Pods` or `build` may point
        // at a directory, so directory-only excludes (`Pods/`, `build/`)
        // must match it and skip before validation rejects an out-of-root
        // target.
        if (ignoreFn(rel) || ignoreFn(rel + '/')) continue;
        const target = (await fs.promises.readlink(abs)).split(path.sep).join('/');
        // An absolute target can never resolve remotely and no sync root
        // can contain it; skip it like pre-symlink clients did (with a
        // warning) instead of failing a previously working sync.
        if (path.posix.isAbsolute(target) || path.win32.isAbsolute(target)) {
          log?.('warn', `skipping symlink ${rel} -> ${target}: absolute targets cannot resolve remotely`);
          continue;
        }
        validateSymlinkTarget(rel, target);
        const sha256 = crypto.createHash('sha256').update(target).digest('hex');
        out.push({
          path: rel,
          size: Buffer.byteLength(target),
          sha256,
          absPath: abs,
          mode: 0,
          linkTarget: target,
        });
        continue;
      }
      if (!ent.isFile()) continue;

      // Check custom ignores for files
      if (ignoreFn(rel)) continue;

      const st = await fs.promises.stat(abs);
      const sha256 = await sha256FileHex(abs);
      // Preserve POSIX permission bits (including +x). Mask out file-type bits.
      const mode = st.mode & 0o7777;
      out.push({ path: rel, size: st.size, sha256, absPath: abs, mode });
    }
  }
  out.sort((a, b) => a.path.localeCompare(b.path));
  return out;
}

async function collectAdditionalFiles(
  additionalFiles: AdditionalFileSyncEntry[] | undefined,
): Promise<FileEntry[]> {
  if (!additionalFiles || additionalFiles.length === 0) {
    return [];
  }
  const out: FileEntry[] = [];
  for (const additionalFile of additionalFiles) {
    // Canonicalize user-supplied remote paths ("./netrc" -> "netrc") so the
    // manifest key matches what the daemon applies and echoes in needFull.
    const remotePath = path.posix.normalize(additionalFile.remotePath);
    const absPath = path.resolve(additionalFile.localPath);
    const st = await fs.promises.stat(absPath);
    if (!st.isFile()) {
      throw new Error(`additional file localPath must be a file: ${additionalFile.localPath}`);
    }
    const sha256 = await sha256FileHex(absPath);
    out.push({
      path: remotePath,
      size: st.size,
      sha256,
      absPath,
      mode: st.mode & 0o7777,
    });
  }
  out.sort((a, b) => a.path.localeCompare(b.path));
  return out;
}

type Xdelta3SourceReader = {
  size: number;
  read(offset: number, into: Uint8Array): number | Promise<number>;
};

type Xdelta3StreamingModule = {
  encode(target: AsyncIterable<Uint8Array>, source: Xdelta3SourceReader): AsyncIterable<Uint8Array>;
};

let xdelta3StreamingReady: Promise<Xdelta3StreamingModule> | null = null;
async function loadXdelta3Streaming(): Promise<Xdelta3StreamingModule> {
  if (!xdelta3StreamingReady) {
    xdelta3StreamingReady = (async () => {
      // Dynamic import so the WASM module is only loaded when sync is actually used.
      // Works in both CJS and ESM outputs emitted by tsc-multi.
      return (await import('@limrun/xdelta3-wasm')) as unknown as Xdelta3StreamingModule;
    })().catch((err) => {
      // Allow retry on a subsequent call if the first init failed.
      xdelta3StreamingReady = null;
      throw err;
    });
  }
  return await xdelta3StreamingReady;
}

async function* fileChunks(filePath: string): AsyncIterable<Uint8Array> {
  for await (const chunk of fs.createReadStream(filePath, { highWaterMark: 1024 * 1024 })) {
    if (chunk instanceof Uint8Array) {
      yield chunk;
    } else {
      yield Buffer.from(chunk);
    }
  }
}

const MIN_XDELTA_TARGET_BYTES = 64 * 1024;
const WATCH_DEBOUNCE_MS = 500;

function defaultMaxPatchBytes(targetSize: number): number {
  // Use the patch only when it is strictly smaller than 90% of the target file.
  return Math.max(0, Math.ceil(targetSize * 0.9) - 1);
}

/**
 * Encode an xdelta3/VCDIFF patch for `target` relative to `basis` and write it
 * to `outPatch`. Returns the size of the resulting patch in bytes.
 *
 * If the encoder would produce a patch larger than `maxPatchBytes`, it short-
 * circuits and this function returns -1 without writing a file, so
 * callers can fall back to a full upload cheaply.
 */
export async function encodeXdelta3Patch(
  basis: string,
  target: string,
  outPatch: string,
  maxPatchBytes: number,
): Promise<number> {
  const xdelta3 = await loadXdelta3Streaming();
  const basisHandle = await fs.promises.open(basis, 'r');
  const basisSize = (await basisHandle.stat()).size;
  const output = fs.createWriteStream(outPatch);
  let bytesWritten = 0;
  let exceededLimit = false;

  const source: Xdelta3SourceReader = {
    size: basisSize,
    read: async (offset, into) => {
      const { bytesRead } = await basisHandle.read(into, 0, into.byteLength, offset);
      return bytesRead;
    },
  };

  try {
    for await (const chunk of xdelta3.encode(fileChunks(target), source)) {
      bytesWritten += chunk.byteLength;
      if (bytesWritten > maxPatchBytes) {
        exceededLimit = true;
        break;
      }
      if (!output.write(chunk)) {
        await once(output, 'drain');
      }
    }

    output.end();
    await once(output, 'finish');
  } catch (err) {
    output.destroy();
    await fs.promises.rm(outPatch, { force: true });
    throw err;
  } finally {
    await basisHandle.close();
  }

  if (exceededLimit) {
    await fs.promises.rm(outPatch, { force: true });
    return -1;
  }
  return bytesWritten;
}

async function cachePut(
  cacheRoot: string,
  relPath: string,
  srcFile: string,
  linkTarget: string | undefined,
  checkedDirs: Set<string>,
): Promise<void> {
  const segments = relPath.split('/');
  const dst = path.join(cacheRoot, segments.join(path.sep));
  // A previous sync may have stored a file or symlink where we now need a directory.
  let ancestor = cacheRoot;
  for (const segment of segments.slice(0, -1)) {
    ancestor = path.join(ancestor, segment);
    if (checkedDirs.has(ancestor)) continue;
    const st = await fs.promises.lstat(ancestor).catch(() => null);
    if (st && !st.isDirectory()) {
      await fs.promises.rm(ancestor, { recursive: true, force: true });
    } else if (st) {
      checkedDirs.add(ancestor);
    }
  }
  await fs.promises.mkdir(path.dirname(dst), { recursive: true });
  // Replace the destination inode when its type doesn't match what we're
  // writing: a stale symlink (copyFile would follow it) or a stale directory
  // (copyFile onto a dir throws EISDIR) left by a since-changed path.
  const st = await fs.promises.lstat(dst).catch(() => null);
  if (st && (st.isSymbolicLink() || st.isDirectory() || linkTarget !== undefined)) {
    await fs.promises.rm(dst, { recursive: true, force: true });
  }
  if (linkTarget !== undefined) {
    await fs.promises.symlink(linkTarget, dst);
    return;
  }
  await fs.promises.copyFile(srcFile, dst);
}

function cacheGet(cacheRoot: string, relPath: string): string {
  return path.join(cacheRoot, relPath.split('/').join(path.sep));
}

// lstat follows intermediate symlinks. A child reached through one belongs to
// the old link target and cannot serve as a basis for the new directory.
async function cacheBasisStat(cacheRoot: string, relPath: string, directories: Map<string, boolean>) {
  let ancestor = cacheRoot;
  for (const segment of relPath.split('/').slice(0, -1)) {
    ancestor = path.join(ancestor, segment);
    let isDirectory = directories.get(ancestor);
    if (isDirectory === undefined) {
      const st = await fs.promises.lstat(ancestor).catch(() => null);
      isDirectory = st?.isDirectory() ?? false;
      directories.set(ancestor, isDirectory);
    }
    if (!isDirectory) return null;
  }
  return fs.promises.lstat(cacheGet(cacheRoot, relPath)).catch(() => null);
}

export async function syncFolder(
  localFolderPath: string,
  opts: FolderSyncOptions,
): Promise<SyncFolderResult> {
  const log = (level: 'debug' | 'info' | 'warn' | 'error', msg: string) => {
    (opts.log ?? noopLogger)(level, `syncFolder: ${msg}`);
  };
  log('debug', `setup ${localFolderPath} watch=${opts.watch} basisCacheDir=${opts.basisCacheDir}`);
  let firstFiles: string | undefined;
  const syncOnce = async (reason?: string): Promise<SyncFolderResult> => {
    const start = nowMs();
    const result = await syncFolderOnce(localFolderPath, opts, reason, (files) => {
      // The first sync may retry with the same files after a failed attempt.
      const repeated = reason !== 'startup' && files === firstFiles;
      firstFiles = reason === 'startup' ? files : undefined;
      return !repeated;
    });
    if (!result) return {};
    opts.onSyncComplete?.({
      bytesSent: result.bytesSent ?? 0,
      durationMs: nowMs() - start,
      ...(result.installedAppPath !== undefined ? { installedAppPath: result.installedAppPath } : {}),
      ...(result.installedBundleId !== undefined ? { installedBundleId: result.installedBundleId } : {}),
    });
    return result;
  };
  if (!opts.watch) {
    return await syncOnce();
  }
  // Start watching before the initial sync, so a change made while it uploads is queued.
  let inFlight = true;
  let queued = false;
  let closed = false;
  let debounceTimer: NodeJS.Timeout | undefined;
  let activeRun: Promise<void> | undefined;

  const run = async (reason: string) => {
    inFlight = true;
    try {
      await syncOnce(reason);
    } finally {
      finishRun();
    }
  };
  const finishRun = () => {
    inFlight = false;
    if (queued && !closed) {
      queued = false;
      startRun('queued-changes');
    }
  };
  const startRun = (reason: string) => {
    if (closed) {
      return;
    }
    if (inFlight) {
      queued = true;
      return;
    }
    const promise = run(reason).catch((err) => {
      log('error', `syncFolder: watch sync failed: ${err instanceof Error ? err.message : String(err)}`);
    });
    activeRun = promise;
    void promise.finally(() => {
      if (activeRun === promise) {
        activeRun = undefined;
      }
    });
  };
  const schedule = (reason: string) => {
    if (closed) {
      return;
    }
    if (debounceTimer) {
      clearTimeout(debounceTimer);
    }
    debounceTimer = setTimeout(() => {
      debounceTimer = undefined;
      startRun(reason);
    }, WATCH_DEBOUNCE_MS);
  };
  const st = await fs.promises.stat(localFolderPath);
  let watcher: { close: () => void };
  if (st.isFile()) {
    const watchedFile = path.basename(localFolderPath);
    const parent = path.dirname(localFolderPath);
    const fsWatcher = fs.watch(parent, (_eventType, filename) => {
      if (!filename || filename.toString() !== watchedFile) return;
      schedule(`change:${watchedFile}`);
    });
    fsWatcher.on('error', (err) =>
      log('error', `watch error, later changes may not sync: ${localFolderPath}: ${err.message}`),
    );
    watcher = { close: () => fsWatcher.close() };
  } else {
    watcher = await watchFolderTree({
      rootPath: localFolderPath,
      log,
      ignoreFn: opts.ignoreFn,
      onChange: (reason) => {
        schedule(reason);
      },
    });
  }

  const stop = () => {
    closed = true;
    queued = false;
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = undefined;
    }
    watcher.close();
  };

  let first: SyncFolderResult;
  try {
    first = await syncOnce('startup');
  } catch (err) {
    stop();
    throw err;
  }
  // macOS also reports changes made just before the watch began, which the first sync already sent.
  // Sending the same files again would reinstall the app, so firstFiles stays for a waiting run.
  if (!queued && !debounceTimer) firstFiles = undefined;
  finishRun();

  return {
    ...first,
    stopWatching: async () => {
      stop();
      await activeRun;
    },
  };
}

async function syncFolderOnce(
  localFolderPath: string,
  opts: FolderSyncOptions,
  reason: string | undefined,
  shouldSend: (files: string) => boolean,
): Promise<SyncFolderResult | undefined> {
  for (let attempt = 0; ; attempt++) {
    const stagingDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'limrun-sync-'));
    try {
      return await syncStagedFolder(localFolderPath, opts, stagingDir, reason, shouldSend);
    } catch (err) {
      if (attempt !== 0 || !isENOENT(err)) throw err;
    } finally {
      await fs.promises.rm(stagingDir, { recursive: true, force: true });
    }
  }
}

async function syncStagedFolder(
  localFolderPath: string,
  opts: FolderSyncOptions,
  stagingDir: string,
  reason: string | undefined,
  shouldSend: (files: string) => boolean,
): Promise<SyncFolderResult | undefined> {
  const totalStart = nowMs();
  const log = opts.log ?? noopLogger;
  const slog = (level: 'debug' | 'info' | 'warn' | 'error', msg: string) => log(level, `syncFolder: ${msg}`);

  const files = await walkFiles(localFolderPath, opts.ignoreFn, opts.syncSymlinks ?? false, slog);
  const additionalFiles = await collectAdditionalFiles(opts.additionalFiles);
  const allFiles = [...files, ...additionalFiles].sort((a, b) => a.path.localeCompare(b.path));
  const fileMap = new Map(allFiles.map((f) => [f.path, f]));

  const syncId = genId('sync');
  const rootName = opts.rootName ?? path.basename(path.resolve(localFolderPath));
  const preferredCompression: 'zstd' | 'gzip' | 'identity' =
    opts.compression ?? ((zlib as any).createZstdCompress ? 'zstd' : 'gzip');

  await fs.promises.mkdir(opts.basisCacheDir, { recursive: true });

  // Track how many bytes we actually transmit to the server (single HTTP request).
  let bytesSentFull = 0;
  let bytesSentDelta = 0;
  let httpSendMsTotal = 0;
  let deltaEncodeMsTotal = 0;
  type EncodedPayload = { payload: FolderSyncHttpPayload; filePath: string };

  // Build payload list by comparing against local basis cache (single-flight/watch assumes server matches cache).
  // lstat, never stat/existsSync: those follow symlinks and misreport a
  // basis symlink (dangling or pointing at another cached file) as the
  // file itself.
  const encodeLimit = concurrencyLimit();
  const basisDirectories = new Map<string, boolean>();
  const changed: FileEntry[] = [];
  const deltaBasisHashes = new Map<FileEntry, string>();
  for (const f of allFiles) {
    const basisPath = cacheGet(opts.basisCacheDir, f.path);
    const basisStat = await cacheBasisStat(opts.basisCacheDir, f.path, basisDirectories);
    if (!basisStat) {
      changed.push(f);
      continue;
    }
    if (f.linkTarget !== undefined) {
      if (!basisStat.isSymbolicLink()) {
        changed.push(f);
        continue;
      }
      const basisTarget = (await fs.promises.readlink(basisPath)).split(path.sep).join('/');
      if (basisTarget !== f.linkTarget) {
        changed.push(f);
      }
      continue;
    }
    if (!basisStat.isFile()) {
      changed.push(f);
      continue;
    }
    const basisSha = await sha256FileHex(basisPath);
    if (basisSha !== f.sha256.toLowerCase()) {
      deltaBasisHashes.set(f, basisSha);
      changed.push(f);
    } else {
      f.size = basisStat.size;
    }
  }

  // Symlink entries travel in the manifest only, with no payloads.
  const changedFiles = changed.filter((f) => f.linkTarget === undefined);
  // Grows in the needFull retry below; sized here so the summary counts
  // every path that actually shipped this sync.
  const changedPaths = new Set(changed.map((f) => f.path));

  // Full uploads, deltas, retries and the next basis must describe the same bytes.
  const staged = new Set<FileEntry>();
  let nextFile = 0;
  async function stage(entry: FileEntry, source: string) {
    const copy = path.join(stagingDir, String(nextFile++));
    await fs.promises.copyFile(source, copy, fs.constants.COPYFILE_FICLONE);
    entry.absPath = copy;
    entry.size = (await fs.promises.stat(copy)).size;
    entry.sha256 = await sha256FileHex(copy);
    staged.add(entry);
  }

  const encodedPayloads = await mapLimit(changedFiles, encodeLimit, async (f): Promise<EncodedPayload> => {
    await stage(f, f.absPath);
    const basisSha = deltaBasisHashes.get(f);
    if (basisSha !== undefined && f.size >= MIN_XDELTA_TARGET_BYTES) {
      const basisPath = cacheGet(opts.basisCacheDir, f.path);
      const tmpDir = await fs.promises.mkdtemp(path.join(stagingDir, 'delta-'));
      const patchPath = path.join(tmpDir, 'patch.xdelta3');
      const encodeStart = nowMs();
      const patchSize = await encodeXdelta3Patch(
        basisPath,
        f.absPath,
        patchPath,
        defaultMaxPatchBytes(f.size),
      );
      const encodeMs = nowMs() - encodeStart;
      deltaEncodeMsTotal += encodeMs;
      if (patchSize >= 0) {
        slog(
          'debug',
          `delta(file): ${path.posix.basename(f.path)} patchSize=${patchSize} encode=${fmtMs(encodeMs)}`,
        );
        bytesSentDelta += patchSize;
        return {
          payload: {
            kind: 'delta',
            path: f.path,
            basisSha256: basisSha.toLowerCase(),
            targetSha256: f.sha256.toLowerCase(),
            length: patchSize,
          },
          filePath: patchPath,
        };
      }
      // Patch too big, fall back to full
      try {
        await fs.promises.rm(tmpDir, { recursive: true, force: true });
      } catch {
        // ignore
      }
    }
    slog('debug', `full(file): ${f.path} size=${f.size}`);
    if (f.size >= LARGE_UPLOAD_NOTICE_BYTES) {
      slog('debug', `uploading large file ${f.path} (${fmtBytes(f.size)})`);
    }
    bytesSentFull += f.size;
    return {
      payload: {
        kind: 'full',
        path: f.path,
        targetSha256: f.sha256.toLowerCase(),
        length: f.size,
      },
      filePath: f.absPath,
    };
  });

  const meta: FolderSyncHttpMeta = {
    id: syncId,
    rootName,
    install: opts.install,
    ...(opts.launchMode ? { launchMode: opts.launchMode } : {}),
    files: allFiles.map((f) => ({
      path: f.path,
      size: f.size,
      sha256: f.sha256.toLowerCase(),
      // Symlink entries carry the target; regular files carry the mode bits.
      ...(f.linkTarget !== undefined ? { link: f.linkTarget } : { mode: f.mode }),
    })),
    payloads: encodedPayloads.map((p) => p.payload),
  };
  if (!shouldSend(JSON.stringify(meta.files))) {
    slog('debug', 'sync skipped: these files were just sent');
    return undefined;
  }
  const hasDelta = encodedPayloads.some((p) => p.payload.kind === 'delta');
  const compression: 'zstd' | 'gzip' | 'identity' =
    opts.compression ?? (hasDelta ? 'identity' : preferredCompression);
  slog(
    'debug',
    `sync started files=${allFiles.length}${reason ? ` reason=${reason}` : ''} compression=${compression}`,
  );

  const sendStart = nowMs();
  let resp: FolderSyncHttpResponse;
  resp = await httpFolderSyncBatch(
    opts,
    meta,
    encodedPayloads.map((p) => ({ filePath: p.filePath })),
    compression,
  );
  httpSendMsTotal += nowMs() - sendStart;

  // Retry once if server needs full for some paths (basis mismatch).
  if (!resp.ok && resp.needFull && resp.needFull.length > 0) {
    const need = new Set(resp.needFull);
    // A daemon that predates symlink support json-drops the `link` field and
    // asks for these entries as full files. Streaming absPath would FOLLOW
    // the link and silently materialize target content remotely, so fail loud
    // instead. (New daemons never put symlink entries in needFull.)
    const needFullLinks = [...need].filter((p) => fileMap.get(p)?.linkTarget !== undefined);
    if (needFullLinks.length > 0) {
      throw new Error(
        "this instance's build daemon does not support symlinks yet (needs an updated limbuild); " +
          `recreate the instance or retry later. Paths: ${needFullLinks.join(', ')}`,
      );
    }
    const retryPayloads: EncodedPayload[] = [];
    for (const p of need) {
      const entry = fileMap.get(p);
      if (!entry) continue;
      if (!staged.has(entry)) {
        // The first request declared this file unchanged against our cached basis.
        const expected = entry.sha256;
        await stage(entry, cacheGet(opts.basisCacheDir, entry.path));
        if (entry.sha256 !== expected) throw new Error(`sync basis changed for ${entry.path}; retry sync`);
      }
      // The retry uploads real bytes: count them (and surface large files)
      // exactly like first-pass fulls, or a fresh-daemon resync of a warm
      // cache reports "sent=0B" while gigabytes upload.
      if (entry.size >= LARGE_UPLOAD_NOTICE_BYTES) {
        slog('debug', `uploading large file ${entry.path} (${fmtBytes(entry.size)})`);
      }
      bytesSentFull += entry.size;
      changedPaths.add(entry.path);
      retryPayloads.push({
        payload: {
          kind: 'full',
          path: entry.path,
          targetSha256: entry.sha256.toLowerCase(),
          length: entry.size,
        },
        filePath: entry.absPath,
      });
    }
    if (retryPayloads.length > 0) {
      slog(
        'debug',
        `daemon requested a full upload for ${retryPayloads.length} files (no matching basis); retrying once`,
      );
      const retryMeta: FolderSyncHttpMeta = {
        ...meta,
        id: genId('sync'),
        payloads: retryPayloads.map((p) => p.payload),
      };
      const retryStart = nowMs();
      resp = await httpFolderSyncBatch(
        opts,
        retryMeta,
        retryPayloads.map((p) => ({ filePath: p.filePath })),
        opts.compression ?? preferredCompression,
      );
      httpSendMsTotal += nowMs() - retryStart;
    }
  }

  // Sync work includes: local hashing + planning + transfers (but excludes finalize/install wait).
  const syncWorkMs = nowMs() - totalStart;
  if (!resp.ok) {
    throw new Error(resp.error ?? 'sync failed');
  }
  const tookMs = nowMs() - totalStart;
  const totalBytes = bytesSentFull + bytesSentDelta;
  slog(
    'debug',
    `sync complete: files=${allFiles.length} changed=${changedPaths.size} sent=${fmtBytes(
      totalBytes,
    )} in ${fmtMs(tookMs)}`,
  );
  slog('debug', `sync timing syncWork=${fmtMs(syncWorkMs)} total=${fmtMs(tookMs)}`);
  const out: SyncFolderResult = { bytesSent: totalBytes };
  if (resp.installedAppPath) {
    out.installedAppPath = resp.installedAppPath;
  }
  if (resp.bundleId) {
    out.installedBundleId = resp.bundleId;
  }
  // Keep the previous basis intact until the server accepts the new tree.
  const checkedDirs = new Set<string>();
  for (const f of allFiles) {
    if (!changedPaths.has(f.path)) continue;
    await cachePut(opts.basisCacheDir, f.path, f.absPath, f.linkTarget, checkedDirs);
  }
  return out;
}
