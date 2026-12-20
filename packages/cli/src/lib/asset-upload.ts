import type Limrun from '@limrun/api';
import { Flags } from '@oclif/core';
import { ByteProgressBar } from './byte-progress';

export const uploadProgressFlag = Flags.boolean({
  description: 'Show upload progress for local files on stderr. `--json` and `--quiet` suppress progress.',
});

export async function uploadAsset(
  client: Limrun,
  params: Limrun.AssetGetOrUploadParams,
  progressLabel?: string,
) {
  // The SDK switches to a streaming request body only when it has a progress callback.
  if (!progressLabel) return client.assets.getOrUpload(params);

  const bar = new ByteProgressBar(progressLabel, false);
  try {
    return await client.assets.getOrUpload({
      ...params,
      onUploadProgress: (sent, total) => bar.update(sent, total),
    });
  } finally {
    bar.stop();
  }
}
