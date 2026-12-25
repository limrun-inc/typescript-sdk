import path from 'path';
import fs from 'fs';
import { Readable } from 'stream';
import { pipeline } from 'stream/promises';
import { Args, Flags } from '@oclif/core';
import { BaseCommand } from '../../base-command';
import { assetPullSelector, localAssetFileName } from '../../lib/asset-pull';
import { ByteProgressBar } from '../../lib/byte-progress';

export default class AssetPull extends BaseCommand {
  static summary = 'Download an asset file';
  static description =
    'Download an asset by ID or by name into a local directory. For reliable automation, prefer an asset ID or ensure the name resolves to exactly one asset.';
  static aliases = ['assets:pull'];
  static examples = [
    '<%= config.bin %> asset pull <ID>',
    '<%= config.bin %> asset pull my-app.apk',
    '<%= config.bin %> asset list --name my-app.apk --json',
    '<%= config.bin %> asset pull <ID> -o ./downloads',
    '<%= config.bin %> asset pull my-app.apk --name my-app.apk',
  ];

  static args = {
    id_or_name: Args.string({ description: 'Asset ID or asset name to download', required: true }),
  };

  static flags = {
    ...BaseCommand.baseFlags,
    name: Flags.string({
      char: 'n',
      description: 'Explicit asset name to search for instead of the positional argument',
    }),
    output: Flags.string({
      char: 'o',
      description: 'Output directory where the downloaded file should be written',
      default: '.',
    }),
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(AssetPull);
    this.setParsedFlags(flags);

    await this.withAuth(async () => {
      let asset: { name: string; signedDownloadUrl?: string };

      const selector = assetPullSelector(args.id_or_name, flags.name);
      if (selector.kind === 'id') {
        const fetched = await this.client.assets.get(selector.id, { includeDownloadUrl: true });
        asset = fetched;
      } else {
        const searchName = selector.name;
        const fetched = await this.client.assets.list({
          nameFilter: searchName,
          includeDownloadUrl: true,
        });
        const list = fetched as any[];
        if (list.length === 0) {
          this.error(`Asset with name "${searchName}" not found`);
        }
        if (list.length > 1) {
          const matches = list
            .map((item) => item.metadata?.id || item.id || item.name || '<unknown>')
            .slice(0, 5)
            .join(', ');
          this.error(
            `Asset name "${searchName}" matched multiple assets (${matches}). Use an asset ID or narrow the name first with \`lim asset list --name "${searchName}" --json\`.`,
          );
        }
        asset = list[0];
      }

      if (!asset.signedDownloadUrl) {
        this.error('Asset does not have a download URL');
      }

      let fileName: string;
      try {
        fileName = localAssetFileName(asset.name);
      } catch (err) {
        this.error(err instanceof Error ? err.message : String(err));
      }

      const outDir = path.resolve(flags.output);
      fs.mkdirSync(outDir, { recursive: true });
      const fullPath = path.join(outDir, fileName);

      this.info(`Pulling to ${fullPath}`);

      const resp = await fetch(asset.signedDownloadUrl);
      if (!resp.ok) {
        const body = await resp.text();
        this.error(`Failed to download file: ${body}`);
      }

      // Fetch decodes the body but Content-Length counts the encoded bytes.
      const totalBytes =
        resp.headers.has('content-encoding') ? 0 : Number(resp.headers.get('content-length'));
      const bar = new ByteProgressBar('Pulling', this.shouldSuppressInfo());
      try {
        if (!resp.body) {
          fs.writeFileSync(fullPath, Buffer.alloc(0));
        } else {
          let transferredBytes = 0;
          const source = Readable.fromWeb(resp.body as any);
          source.on('data', (chunk: Buffer) => {
            transferredBytes += chunk.length;
            bar.update(transferredBytes, totalBytes);
          });
          await pipeline(source, fs.createWriteStream(fullPath));
        }
      } finally {
        bar.stop();
      }
      this.outputResult({ localPath: fullPath, bytes: fs.statSync(fullPath).size }, `Saved to ${fullPath}`);
    });
  }
}
