import { Args } from '@oclif/core';
import { openChromeUrl } from '@limrun/api';
import { BaseCommand } from '../../base-command';
import { desktopIdFlag } from '../../lib/desktop-platform';

export default class ChromeOpenUrl extends BaseCommand {
  static summary = 'Open a URL in a Chrome instance';
  static description =
    "Load a URL in the browser's first tab and bring the tab to the front, opening a tab when there is none. " +
    'Returns once the browser has the response, before the page finishes loading; a URL that cannot load, ' +
    'such as an unknown host, fails.';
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
      // DevTools alone loads the URL, so no signaling connection is opened.
      const target = this.resolveChromeTarget(flags.id);
      await openChromeUrl(await this.desktopConnection(target, this.client.chromeInstances), args.url);
      this.outputResult({ ok: true, instanceId: target.id, url: args.url }, `Opened ${args.url}`);
    });
  }
}
