import path from 'node:path';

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
