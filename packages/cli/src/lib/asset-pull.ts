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
 */
export function localAssetFileName(assetName: string): string {
  if (assetName.includes('\0')) {
    throw new Error(`Asset name ${JSON.stringify(assetName)} cannot be saved as a local file.`);
  }
  const fileName = path.posix.basename(assetName.replace(/\\/g, '/'));
  if (!fileName || fileName === '.' || fileName === '..') {
    throw new Error(`Asset name ${JSON.stringify(assetName)} cannot be saved as a local file.`);
  }
  return fileName;
}

/**
 * Saves a download through a temporary file renamed into place, so an earlier file stays as it was
 * when the download fails. Follows a symlink and keeps the permissions of the file it replaces.
 */
export async function saveDownload(source: Readable, filePath: string): Promise<void> {
  let target = filePath;
  let mode: number | undefined;
  if (fs.existsSync(filePath)) {
    // A rename would replace even a read-only file.
    fs.accessSync(filePath, fs.constants.W_OK);
    target = fs.realpathSync(filePath);
    mode = fs.statSync(target).mode & 0o777;
  }
  const temporary = path.join(path.dirname(target), `.lim-pull-${process.pid}-${Date.now()}`);
  // Opened before the download is read, so a failure always finds a file to remove.
  const fd = fs.openSync(temporary, 'wx', mode);
  try {
    if (mode !== undefined) fs.fchmodSync(fd, mode);
    await pipeline(source, fs.createWriteStream(temporary, { fd }));
    fs.renameSync(temporary, target);
  } catch (err) {
    fs.rmSync(temporary, { force: true });
    throw err;
  }
}
