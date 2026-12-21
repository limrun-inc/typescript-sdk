import type Limrun from '@limrun/api';
import { Flags } from '@oclif/core';
import { ByteProgressBar } from './byte-progress';
import { formatBytes } from './bytes';

export const installProgressFlag = Flags.boolean({
  description:
    'Show upload and install progress for local files on stderr, including with `--json`. `--quiet` suppresses progress.',
});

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
