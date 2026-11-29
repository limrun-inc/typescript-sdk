import { Buffer } from 'buffer';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { pipeline } from 'stream/promises';
import * as yauzl from 'yauzl';

type LogFn = (level: 'debug' | 'info' | 'warn' | 'error', msg: string) => void;

export type PreparedAppBundle = {
  appPath: string;
  cacheIdentityPath: string;
  isArchive: boolean;
  archivePath?: string;
};

export type ArchiveWatcher = {
  close: () => Promise<void>;
};

const noopLogger: LogFn = () => {};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function stableArchiveRoot(archivePath: string): string {
  const resolved = path.resolve(archivePath);
  const hash = crypto.createHash('sha1').update(resolved).digest('hex').slice(0, 12);
  const base = path
    .basename(resolved, path.extname(resolved))
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const safeBase = base === '' ? 'app' : base;
  return path.join(os.tmpdir(), `limrun-sync-app-${safeBase}-${hash}`);
}

function stableAppPath(archivePath: string): string {
  return path.join(stableArchiveRoot(archivePath), 'Extracted.app');
}

function toZipPath(name: string): string {
  return name.replace(/\\/g, '/');
}

function isUnsafeZipPath(name: string): boolean {
  if (name.includes('\0')) return true;
  if (path.posix.isAbsolute(name)) return true;
  return name.split('/').some((part) => part === '..');
}

function entryMode(entry: yauzl.Entry): number {
  return (entry.externalFileAttributes >>> 16) & 0xffff;
}

function isSymlinkEntry(entry: yauzl.Entry): boolean {
  return (entryMode(entry) & 0o170000) === 0o120000;
}

function isDirectoryEntry(entry: yauzl.Entry): boolean {
  return entry.fileName.endsWith('/');
}

function entryPerm(entry: yauzl.Entry, fallback: number): number {
  return entryMode(entry) & 0o7777 || fallback;
}

async function openZip(
  archivePath: string,
  expected = 'a valid app bundle directory or ZIP/IPA archive',
): Promise<yauzl.ZipFile> {
  try {
    return await yauzl.openPromise(archivePath, {
      autoClose: false,
      lazyEntries: true,
      strictFileNames: true,
      validateEntrySizes: true,
    });
  } catch (err) {
    const message = err instanceof Error ? `: ${err.message}` : '';
    throw new Error(`The path is not ${expected}: ${archivePath}${message}`);
  }
}

async function readEntries(zip: yauzl.ZipFile): Promise<yauzl.Entry[]> {
  const entries: yauzl.Entry[] = [];
  for await (const entry of zip.eachEntry()) {
    entries.push(entry);
  }
  return entries;
}

async function ensureDirectoryNotSymlink(dir: string): Promise<void> {
  const stat = await fs.promises.lstat(dir).catch((err: NodeJS.ErrnoException) => {
    if (err.code === 'ENOENT') return null;
    throw err;
  });
  if (stat && (!stat.isDirectory() || stat.isSymbolicLink())) {
    await fs.promises.rm(dir, { recursive: true, force: true });
  }
  await fs.promises.mkdir(dir, { recursive: true });
}

function discoverPayloadApp(entries: yauzl.Entry[], archivePath: string): string {
  const appNames = new Set<string>();
  const appsWithInfoPlist = new Set<string>();

  for (const entry of entries) {
    const name = toZipPath(entry.fileName);
    if (isUnsafeZipPath(name)) {
      throw new Error(`ZIP entry has an unsafe path: ${entry.fileName}`);
    }
    if (isDirectoryEntry(entry)) {
      continue;
    }
    const rest = name.startsWith('Payload/') ? name.slice('Payload/'.length) : '';
    if (rest === '') {
      continue;
    }
    const [appName, ...parts] = rest.split('/');
    if (!appName?.endsWith('.app')) {
      continue;
    }
    appNames.add(appName);
    if (parts.join('/') === 'Info.plist') {
      appsWithInfoPlist.add(appName);
    }
  }

  if (appNames.size === 0) {
    throw new Error(`ZIP/IPA archive contains no Payload/*.app bundle: ${archivePath}`);
  }
  if (appNames.size > 1) {
    throw new Error(
      `ZIP/IPA archive contains more than one Payload/*.app bundle (${[...appNames].join(
        ', ',
      )}); expected exactly one`,
    );
  }

  const appName = [...appNames][0]!;
  if (!appsWithInfoPlist.has(appName)) {
    throw new Error(`ZIP/IPA archive app bundle is missing Info.plist: Payload/${appName}/Info.plist`);
  }
  return appName;
}

async function extractEntry(
  zip: yauzl.ZipFile,
  entry: yauzl.Entry,
  target: string,
  appRoot: string,
): Promise<void> {
  if (isDirectoryEntry(entry)) {
    await fs.promises.mkdir(target, { recursive: true, mode: entryPerm(entry, 0o755) });
    return;
  }

  await fs.promises.mkdir(path.dirname(target), { recursive: true });
  if (isSymlinkEntry(entry)) {
    const stream = await zip.openReadStreamPromise(entry);
    const chunks: Buffer[] = [];
    for await (const chunk of stream) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    const linkTarget = Buffer.concat(chunks).toString('utf8');
    const resolved = path.resolve(path.dirname(target), linkTarget);
    const appRootResolved = path.resolve(appRoot);
    if (resolved !== appRootResolved && !resolved.startsWith(appRootResolved + path.sep)) {
      throw new Error(`ZIP/IPA symlink escapes app bundle: ${entry.fileName} -> ${linkTarget}`);
    }
    await fs.promises.rm(target, { force: true });
    await fs.promises.symlink(linkTarget, target);
    return;
  }

  const stream = await zip.openReadStreamPromise(entry);
  await pipeline(stream, fs.createWriteStream(target, { mode: entryPerm(entry, 0o644) }));
  await fs.promises.chmod(target, entryPerm(entry, 0o644));
}

/**
 * Extracts a ZIP of plain files and folders, entries at its root, into dir,
 * which must not exist yet. The archive comes from a remote machine, so an entry
 * outside dir is refused, and so is any symlink: one could point through
 * another to a place a path check never sees, and result bundles have none.
 */
export async function extractZipToDirectory(archivePath: string, dir: string): Promise<void> {
  const zip = await openZip(archivePath, 'a valid ZIP archive');
  try {
    await fs.promises.mkdir(dir);
    for (const entry of await readEntries(zip)) {
      const name = toZipPath(entry.fileName);
      if (isUnsafeZipPath(name)) {
        throw new Error(`ZIP entry has an unsafe path: ${entry.fileName}`);
      }
      if (isSymlinkEntry(entry)) {
        throw new Error(`ZIP entry is a symlink: ${entry.fileName}`);
      }
      await extractEntry(zip, entry, path.join(dir, ...name.split('/')), dir);
    }
  } finally {
    zip.close();
  }
}

export async function extractAppArchiveToStablePath(archivePath: string): Promise<PreparedAppBundle> {
  const resolvedArchivePath = path.resolve(archivePath);
  const appPath = stableAppPath(resolvedArchivePath);
  const stableRoot = path.dirname(appPath);

  await ensureDirectoryNotSymlink(stableRoot);
  const zip = await openZip(resolvedArchivePath);
  try {
    const entries = await readEntries(zip);
    const appName = discoverPayloadApp(entries, resolvedArchivePath);
    const payloadPrefix = `Payload/${appName}/`;
    await fs.promises.rm(appPath, { recursive: true, force: true });
    await ensureDirectoryNotSymlink(appPath);

    for (const entry of entries) {
      const name = toZipPath(entry.fileName);
      if (name !== `Payload/${appName}` && !name.startsWith(payloadPrefix)) {
        continue;
      }
      const rel = name === `Payload/${appName}` ? '' : name.slice(payloadPrefix.length);
      if (rel === '') {
        await fs.promises.mkdir(appPath, { recursive: true });
        continue;
      }
      if (isUnsafeZipPath(rel)) {
        throw new Error(`ZIP entry has an unsafe app-relative path: ${entry.fileName}`);
      }
      const target = path.join(appPath, rel.split('/').join(path.sep));
      const stagingAppResolved = path.resolve(appPath);
      const targetResolved = path.resolve(target);
      if (
        targetResolved !== stagingAppResolved &&
        !targetResolved.startsWith(stagingAppResolved + path.sep)
      ) {
        throw new Error(`ZIP entry escapes app bundle: ${entry.fileName}`);
      }
      await extractEntry(zip, entry, target, appPath);
    }

    return {
      appPath,
      cacheIdentityPath: resolvedArchivePath,
      isArchive: true,
      archivePath: resolvedArchivePath,
    };
  } finally {
    zip.close();
  }
}

export async function prepareAppBundlePath(inputPath: string): Promise<PreparedAppBundle> {
  const resolvedPath = path.resolve(inputPath);
  const stat = await fs.promises.stat(resolvedPath);
  if (stat.isDirectory()) {
    return {
      appPath: resolvedPath,
      cacheIdentityPath: resolvedPath,
      isArchive: false,
    };
  }
  if (!stat.isFile()) {
    throw new Error(`The path is neither an app bundle directory nor a ZIP/IPA archive: ${inputPath}`);
  }
  return await extractAppArchiveToStablePath(resolvedPath);
}

async function waitForStableArchiveFile(archivePath: string, shouldStop: () => boolean): Promise<boolean> {
  const deadline = Date.now() + 10_000;
  let previous: { size: number; mtimeMs: number } | undefined;

  while (!shouldStop() && Date.now() < deadline) {
    const stat = await fs.promises.stat(archivePath).catch((err: NodeJS.ErrnoException) => {
      if (err.code === 'ENOENT') return null;
      throw err;
    });

    if (stat?.isFile()) {
      const current = { size: stat.size, mtimeMs: stat.mtimeMs };
      if (previous && previous.size === current.size && previous.mtimeMs === current.mtimeMs) {
        return true;
      }
      previous = current;
    } else {
      previous = undefined;
    }

    await sleep(100);
  }

  return false;
}

export function watchAppArchive(opts: {
  archivePath: string;
  log?: LogFn;
  onExtracted?: () => void | Promise<void>;
}): ArchiveWatcher {
  const archivePath = path.resolve(opts.archivePath);
  const log = opts.log ?? noopLogger;
  const parentDir = path.dirname(archivePath);
  const archiveBase = path.basename(archivePath);
  let timer: NodeJS.Timeout | undefined;
  let inFlight = false;
  let queued = false;
  let closed = false;
  let activeRun: Promise<void> | undefined;

  const run = async () => {
    inFlight = true;
    try {
      const ready = await waitForStableArchiveFile(archivePath, () => closed);
      if (!ready) {
        if (!closed) {
          log('warn', `ZIP/IPA archive did not become readable after change: ${archivePath}`);
        }
        return;
      }
      await extractAppArchiveToStablePath(archivePath);
      log('debug', `re-extracted ZIP/IPA archive: ${archivePath}`);
      await opts.onExtracted?.();
    } catch (err) {
      log(
        'error',
        `failed to re-extract ZIP/IPA archive ${archivePath}: ${err instanceof Error ? err.message : err}`,
      );
    } finally {
      inFlight = false;
      if (queued && !closed) {
        queued = false;
        startRun();
      }
    }
  };
  const startRun = () => {
    if (closed) return;
    if (inFlight) {
      queued = true;
      return;
    }
    const promise = run();
    activeRun = promise;
    void promise.finally(() => {
      if (activeRun === promise) {
        activeRun = undefined;
      }
    });
  };

  const schedule = () => {
    if (closed) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = undefined;
      startRun();
    }, 500);
  };

  const watcher = fs.watch(parentDir, (_eventType, filename) => {
    if (filename?.toString() === archiveBase) {
      schedule();
    }
  });
  log('debug', `watchAppArchive: ${archivePath}`);

  return {
    close: async () => {
      closed = true;
      queued = false;
      if (timer) {
        clearTimeout(timer);
        timer = undefined;
      }
      watcher.close();
      await activeRun;
    },
  };
}
