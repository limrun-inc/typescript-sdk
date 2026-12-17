import { Args } from '@oclif/core';
import { BaseCommand } from '../../base-command';
import { desktopIdFlag } from '../../lib/desktop-platform';

export default class ChromeOpenUrl extends BaseCommand {
  static summary = 'Open a URL in a Chrome instance';
  static description =
    "Load a URL in the browser's tab and bring the tab to the front. Returns once the browser has the " +
    'response, before the page finishes loading; a URL that cannot load, such as an unknown host, fails.';
  static examples = [
    '<%= config.bin %> chrome open-url https://example.com',
    '<%= config.bin %> chrome open-url https://example.com --id <instance-ID> --json',
  ];

  static args = {
    url: Args.string({ description: 'URL to open', required: true }),
  };

  static flags = {
    ...BaseCommand.baseFlags,
    id: desktopIdFlag('chrome'),
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(ChromeOpenUrl);
    this.setParsedFlags(flags);
    await this.withAuth(async () => {
      const { id, client } = await this.resolveChromeClient(flags.id);
      await client.openUrl(args.url);
      this.outputResult({ ok: true, instanceId: id, url: args.url }, `Opened ${args.url}`);
    });
  }
}
