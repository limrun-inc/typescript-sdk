import { Args, Flags } from '@oclif/core';
import { BaseCommand } from '../../base-command';
import { macAppDownload, uploadMacApp } from '../../lib/mac-app-upload';

export default class MacosInstall extends BaseCommand {
  static aliases = ['macos:install-app'];

  static summary = 'Install a Mac app on a running macOS instance';
  static description =
    "Install a Mac app into the guest user's ~/Applications from a local .app folder or archive, an asset " +
    'name, or a URL. An archive is a tar.gz or zip of one .app, such as the asset ' +
    '`lim xcode build --sdk macosx --upload` publishes. Local files are uploaded to asset storage first.';

  static examples = [
    '<%= config.bin %> macos install --asset-name preview/my-app/pr-12-macos --launch-mode ForegroundIfRunning',
    '<%= config.bin %> macos install ./build/Hello.app',
    '<%= config.bin %> macos install https://example.com/Hello.app.zip --id <instance-ID>',
  ];

  static args = {
    path_or_url: Args.string({
      description: 'Local .app folder or archive, or a URL of an archive',
      required: false,
    }),
  };

  static flags = {
    ...BaseCommand.baseFlags,
    'asset-name': Flags.string({
      description: 'Install an existing asset by exact name.',
      exclusive: ['asset-ttl'],
    }),
    id: Flags.string({ description: 'macOS instance ID. Defaults to the last created macOS instance.' }),
    md5: Flags.string({
      description: "MD5 digest of a URL's archive, which the instance checks the download against.",
    }),
    'launch-mode': Flags.string({
      description: 'Open the app once installed. Omit to install it without opening.',
      options: ['ForegroundIfRunning', 'RelaunchIfRunning'],
    }),
    'asset-ttl': Flags.string({
      description:
        'When uploading a local file, set its asset time-to-live as a Go duration (e.g. "24h", min 1m). Defaults to no expiry.',
    }),
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(MacosInstall);
    this.setParsedFlags(flags);
    const source = args.path_or_url;
    if (Boolean(source) === Boolean(flags['asset-name'])) {
      this.error('Provide a local path or URL, or --asset-name, but not both.');
    }
    await this.withAuth(async () => {
      // Named and uploaded apps install from a signed URL, so the instance needs no read grant.
      let download: { url: string; md5?: string };
      if (flags['asset-name']) {
        download = await macAppDownload(this.client, flags['asset-name']);
      } else if (source!.startsWith('http://') || source!.startsWith('https://')) {
        download = { url: source! };
      } else {
        const asset = await uploadMacApp(this.client, source!, flags['asset-ttl'], (line) => this.info(line));
        download = { url: asset.signedDownloadUrl, ...(asset.md5 && { md5: asset.md5 }) };
      }
      const md5 = flags.md5 ?? download.md5;
      const options = {
        ...(md5 && { md5 }),
        ...(flags['launch-mode'] && {
          launchMode: flags['launch-mode'] as 'ForegroundIfRunning' | 'RelaunchIfRunning',
        }),
      };
      const { result } = await this.runMacosCommand(
        flags.id,
        'install-app',
        [download.url, options],
        (client) => client.installApp(download.url, options),
        // The instance downloads the whole archive first; the SDK allows it 10 minutes.
        10 * 60_000 + 30_000,
      );
      this.outputResult(result, `Installed ${result.bundleId}`);
    });
  }
}
