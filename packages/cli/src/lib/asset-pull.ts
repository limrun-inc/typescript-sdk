import path from 'node:path';

const assetIdPattern = /^asset_[0-7][0-9a-hjkmnp-tv-z]{25}$/;

export function isAssetId(value: string): boolean {
  return assetIdPattern.test(value);
}

export type AssetPullSelector = { kind: 'id'; id: string } | { kind: 'name'; name: string };

/**
 * Select how `asset pull` resolves its target: a valid asset ID goes to the
 * by-ID endpoint; an explicit --name or anything that only looks like an ID
 * (for example `my_app.apk`) is looked up by name.
 */
export function assetPullSelector(idOrName: string, nameFlag?: string): AssetPullSelector {
  if (nameFlag) {
    return { kind: 'name', name: nameFlag };
  }
  return isAssetId(idOrName) ? { kind: 'id', id: idOrName } : { kind: 'name', name: idOrName };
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
