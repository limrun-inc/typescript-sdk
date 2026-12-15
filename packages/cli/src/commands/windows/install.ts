import { Args, Flags } from '@oclif/core';
import { BaseCommand } from '../../base-command';

export default class WindowsInstall extends BaseCommand {
  static aliases = ['windows:install-app'];

  static summary = 'Install an app on a running Windows instance';
  static description =
    'Install an app from the URL of an .msi or .exe installer. The instance downloads it and runs it as the ' +
    'logged-on user with administrator rights: an .msi silently, an .exe as is, so pass an .exe that installs ' +
    'without a prompt. Local files and asset names are not supported; pass a URL the instance can download.';

  static examples = [
    '<%= config.bin %> windows install https://example.com/MyApp.msi',
    '<%= config.bin %> windows install https://example.com/MyAppSetup.exe --launch-mode ForegroundIfRunning',
    '<%= config.bin %> windows install https://example.com/MyApp.msi --md5 <digest> --id <instance-ID>',
  ];

  static args = {
    url: Args.string({ description: 'URL of an .msi or .exe installer', required: true }),
  };

  static flags = {
    ...BaseCommand.baseFlags,
    id: Flags.string({ description: 'Windows instance ID. Defaults to the last created Windows instance.' }),
    md5: Flags.string({
      description: 'MD5 digest of the installer, which the instance checks the download against.',
    }),
    'launch-mode': Flags.string({
      description: 'Open the app the install added once it is installed. Omit to leave it closed.',
      options: ['ForegroundIfRunning', 'RelaunchIfRunning'],
    }),
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(WindowsInstall);
    this.setParsedFlags(flags);
    if (!/^https?:\/\//i.test(args.url)) {
      this.error(
        `Expected the http or https URL of an .msi or .exe installer, got ${args.url}. ` +
          'Windows instances do not install local files or assets: host the installer where the instance can download it and pass that URL.',
      );
    }
    await this.withAuth(async () => {
      const { client } = await this.resolveWindowsClient(flags.id);
      const result = await client.installApp(args.url, {
        ...(flags.md5 && { md5: flags.md5 }),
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
