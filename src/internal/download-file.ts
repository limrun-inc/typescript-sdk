import fs from 'fs';
import path from 'path';
import { Readable } from 'stream';
import { pipeline } from 'stream/promises';

import { nodeProxyTransport } from './proxy-transport';
import { bearer, type TokenSource } from '../token-source';

export async function downloadFileToLocalPath(
  url: string,
  token: string | TokenSource,
  localPath: string,
  onProgress?: (downloadedBytes: number, totalBytes: number) => void,
): Promise<void> {
  const maxRetries = 3;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const response = await nodeProxyTransport.fetch(url, {
      method: 'GET',
      headers: {
        Authorization: await bearer(token),
      },
    });
    if (!response.ok) {
      const errorBody = await response.text();
      const isRetriable = response.status >= 500 && response.status < 600;
      if (isRetriable && attempt < maxRetries) {
        continue;
      }
      throw new Error(`Download failed: ${response.status} ${errorBody}`);
    }
    if (!response.body) {
      throw new Error('Download failed: response body is missing');
    }
    const directory = path.dirname(localPath);
    await fs.promises.mkdir(directory, { recursive: true });
    const temporaryPath = path.join(
      directory,
      `.lim-download-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    );
    const source = Readable.fromWeb(response.body as any);
    if (onProgress) {
      const totalBytes = Number(response.headers.get('content-length') ?? 0);
      let downloadedBytes = 0;
      source.on('data', (chunk: Buffer) => {
        downloadedBytes += chunk.length;
        onProgress(downloadedBytes, totalBytes);
      });
    }
    try {
      await pipeline(source, fs.createWriteStream(temporaryPath));
      await fs.promises.rename(temporaryPath, localPath);
      return;
    } catch (err) {
      await fs.promises.rm(temporaryPath, { force: true }).catch(() => {});
      throw err;
    }
  }
}
