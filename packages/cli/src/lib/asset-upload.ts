import type Limrun from '@limrun/api';
import { Flags } from '@oclif/core';
import { ByteProgressBar } from './byte-progress';
import { formatBytes } from './bytes';

export const installProgressFlag = Flags.boolean({
  description:
    'Show local install progress on stderr. Automatic in interactive terminals. Use this flag in CI, with redirects or with `--json`. `--quiet` suppresses progress.',
});

export function shouldShowInstallProgress(flags: {
  progress?: boolean;
  json: boolean;
  quiet: boolean;
}): boolean {
  if (flags.quiet) return false;
  if (flags.progress) return true;

  // Keep the existing output when a script captures either stream.
  return Boolean(process.stdout.isTTY && process.stderr.isTTY && !flags.json && !process.env['CI']);
}

export async function uploadAsset(
  client: Limrun,
  params: Limrun.AssetGetOrUploadParams,
  progressLabel?: string,
) {
  // The SDK switches to a streaming request body only when it has a progress callback.
  if (!progressLabel) return client.assets.getOrUpload(params);

  const bar = new ByteProgressBar(progressLabel, false);
  let uploadSize = 0;
  try {
    const asset = await client.assets.getOrUpload({
      ...params,
      onUploadProgress(sent, total) {
        if (sent < total) return bar.update(sent, total);

        // The SDK queues the last chunk before storage accepts the upload.
        bar.stop();
        uploadSize = total;
        process.stderr.write('Waiting for storage to confirm the upload...\n');
      },
    });
    if (uploadSize) process.stderr.write(`Uploaded ${formatBytes(uploadSize)} (100%)\n`);
    return asset;
  } finally {
    bar.stop();
  }
}
