import { Args, Flags } from '@oclif/core';
import { BaseCommand } from '../../base-command';
import { appDownload, uploadApp } from '../../lib/app-upload';

export default class WindowsInstall extends BaseCommand {
  static aliases = ['windows:install-app'];

  static summary = 'Install an app on a running Windows instance';
  static description =
    "Install an app from an .msi or .exe installer, a portable .exe, or a zip or tar.gz of the app's folder, " +
    'given as a local file or folder, an asset name, or a URL. The instance runs an installer as the logged-on ' +
    'user with administrator rights: an .msi, or an NSIS, Inno Setup, WiX Burn or Squirrel .exe, silently; an ' +
    'InstallShield, Advanced Installer or 7-Zip .exe, or one named like setup or install, as is, so pass one ' +
    'that installs without a prompt. Any other .exe is a portable app. It unpacks an archive, or copies a ' +
    "portable .exe, into the user's %LOCALAPPDATA%\\Programs and adds the app to the Start menu. An " +
    'electron-builder portable .exe runs as an installer, so pass its folder or a zip instead. A local folder is ' +
    'archived, and local files are uploaded to asset storage first.';

  static examples = [
    '<%= config.bin %> windows install ./dist/MyApp --launch-mode ForegroundIfRunning',
    '<%= config.bin %> windows install ./MyApp.msi',
    '<%= config.bin %> windows install --asset-name preview/my-app/pr-12-windows',
    '<%= config.bin %> windows install https://example.com/MyAppSetup.exe --md5 <digest> --id <instance-ID>',
  ];

  static args = {
    path_or_url: Args.string({
      description: 'Local installer, archive or app folder, or a URL of an installer or archive',
      required: false,
    }),
  };

  static flags = {
    ...BaseCommand.baseFlags,
    'asset-name': Flags.string({
      description: 'Install an existing asset by exact name.',
      exclusive: ['asset-ttl'],
    }),
    id: Flags.string({ description: 'Windows instance ID. Defaults to the last created Windows instance.' }),
    md5: Flags.string({
      description: "MD5 digest of a URL's download, which the instance checks the download against.",
    }),
    'launch-mode': Flags.string({
      description: 'Open the app the install added once it is installed. Omit to leave it closed.',
      options: ['ForegroundIfRunning', 'RelaunchIfRunning'],
    }),
    'asset-ttl': Flags.string({
      description:
        'When uploading a local file, set its asset time-to-live as a Go duration (e.g. "24h", min 1m). Defaults to no expiry.',
    }),
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(WindowsInstall);
    this.setParsedFlags(flags);
    const source = args.path_or_url;
    if (Boolean(source) === Boolean(flags['asset-name'])) {
      this.error('Provide a local path or URL, or --asset-name, but not both.');
    }
    await this.withAuth(async () => {
      // Named and uploaded apps install from a signed URL, so the instance needs no read grant.
      let download: { url: string; md5?: string };
      if (flags['asset-name']) {
        download = await appDownload(this.client, flags['asset-name']);
      } else if (/^https?:\/\//i.test(source!)) {
        download = { url: source! };
      } else {
        const asset = await uploadApp(
          this.client,
          source!,
          flags['asset-ttl'],
          (line) => this.info(line),
          'windows',
        );
        download = { url: asset.signedDownloadUrl, ...(asset.md5 && { md5: asset.md5 }) };
      }
      const md5 = flags.md5 ?? download.md5;
      const { client } = await this.resolveWindowsClient(flags.id);
      const result = await client.installApp(download.url, {
        ...(md5 && { md5 }),
        ...(flags['launch-mode'] && {
          launchMode: flags['launch-mode'] as 'ForegroundIfRunning' | 'RelaunchIfRunning',
        }),
      });
      this.outputResult(
        result,
        result.bundleId ? `Installed ${result.bundleId}` : 'Installed; the installer added no app',
      );
    });
  }
}
