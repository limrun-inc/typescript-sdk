import fs from 'node:fs';
import path from 'node:path';
import type { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const assetIdPattern = /^asset_[0-7][0-9a-hjkmnp-tv-z]{25}$/;

/** Tells an asset ID from a name that only looks like one, such as `my_app.apk`. */
export function isAssetId(value: string): boolean {
  return assetIdPattern.test(value);
}

/**
 * The local file name for an asset. Asset names may contain slashes and are
 * server-controlled, so only their final path component is written inside the
 * output directory; `.`/`..` and NUL are refused instead of writing outside it.
 * Windows would save `a:b` as a hidden stream of the file `a`, so it refuses a colon too.
 */
export function localAssetFileName(assetName: string): string {
  if (assetName.includes('\0')) {
    throw new Error(`Asset name ${JSON.stringify(assetName)} cannot be saved as a local file.`);
  }
  const fileName = path.posix.basename(assetName.replace(/\\/g, '/'));
  const hiddenStream = process.platform === 'win32' && fileName.includes(':');
  if (!fileName || fileName === '.' || fileName === '..' || hiddenStream) {
    throw new Error(`Asset name ${JSON.stringify(assetName)} cannot be saved as a local file.`);
  }
  return fileName;
}

/**
 * Saves a download through a temporary file renamed into place, so an earlier file stays as it was
 * when the download fails or is interrupted. Follows a symlink and keeps the permissions of the file
 * it replaces.
 */
export async function saveDownload(source: Readable, filePath: string): Promise<void> {
  const target = followSymlinks(filePath);
  let mode: number | undefined;
  if (fs.existsSync(target)) {
    // A rename would replace even a read-only file.
    fs.accessSync(target, fs.constants.W_OK);
    mode = fs.statSync(target).mode & 0o777;
  }
  const temporary = path.join(path.dirname(target), `.lim-pull-${process.pid}-${Date.now()}`);
  // Opened before the download is read, so a failure always finds a file to remove.
  const fd = fs.openSync(temporary, 'wx', mode);
  const onSignal = (signal: NodeJS.Signals) => {
    stopListening();
    fs.rmSync(temporary, { force: true });
    // With the listeners gone, the signal ends the process as usual.
    process.kill(process.pid, signal);
  };
  const stopListening = () => {
    process.off('SIGINT', onSignal);
    process.off('SIGTERM', onSignal);
  };
  process.on('SIGINT', onSignal);
  process.on('SIGTERM', onSignal);
  try {
    if (mode !== undefined) fs.fchmodSync(fd, mode);
    await pipeline(source, fs.createWriteStream(temporary, { fd }));
    fs.renameSync(temporary, target);
  } catch (err) {
    fs.rmSync(temporary, { force: true });
    throw err;
  } finally {
    stopListening();
  }
}

/** The file that a write to `filePath` reaches, even when that file does not exist yet. */
function followSymlinks(filePath: string): string {
  // Unlike existsSync, statSync reports links that point at each other.
  if (fs.statSync(filePath, { throwIfNoEntry: false })) return fs.realpathSync.native(filePath);
  const folder = fs.realpathSync.native(path.dirname(filePath));
  const file = path.join(folder, path.basename(filePath));
  if (!fs.lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink()) return file;
  const link = fs.readlinkSync(file);
  // On Windows, a link such as `\builds\app.apk` stays on its own drive, not the current one.
  if (process.platform === 'win32') return followSymlinks(path.resolve(folder, link));
  // path.join would drop `linked/..` as text, but the folder above a linked one is somewhere else.
  return followSymlinks(path.isAbsolute(link) ? link : `${folder}${path.sep}${link}`);
}
