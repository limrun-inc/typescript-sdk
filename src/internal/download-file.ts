import fs from 'fs';
import { Readable } from 'stream';
import { pipeline } from 'stream/promises';

import { writeFileAtomically } from './file-transfer';
import { nodeProxyTransport } from './proxy-transport';
import { bearer, type TokenSource } from '../token-source';

/** GETs `url` into the file `localPath`. An earlier file stays as it was when the download fails. */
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
    let source: AsyncIterable<Buffer> = Readable.fromWeb(response.body as any);
    if (onProgress) {
      source = reportProgress(source, Number(response.headers.get('content-length') ?? 0), onProgress);
    }
    await replaceFile(source, localPath);
    return;
  }
}

/** Replaces the contents of `localPath`, following a symlink and keeping the file's permissions. */
async function replaceFile(source: AsyncIterable<Buffer>, localPath: string): Promise<void> {
  const existing = await fs.promises.stat(localPath).catch(() => undefined);
  if (!existing) {
    await writeFileAtomically(source, localPath);
  } else if (existing.isFile()) {
    await writeFileAtomically(source, await fs.promises.realpath(localPath), existing.mode & 0o777);
  } else {
    // A device or a pipe, such as /dev/null, is written to; a rename would replace it.
    await pipeline(source, fs.createWriteStream(localPath));
  }
}

async function* reportProgress(
  source: AsyncIterable<Buffer>,
  totalBytes: number,
  onProgress: (downloadedBytes: number, totalBytes: number) => void,
): AsyncGenerator<Buffer> {
  let downloadedBytes = 0;
  for await (const chunk of source) {
    downloadedBytes += chunk.length;
    onProgress(downloadedBytes, totalBytes);
    yield chunk;
  }
}
