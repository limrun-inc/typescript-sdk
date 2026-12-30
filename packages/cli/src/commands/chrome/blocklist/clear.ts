import { BaseCommand } from '../../../base-command';
import { desktopIdFlag } from '../../../lib/desktop-platform';

export default class ChromeBlocklistClear extends BaseCommand {
  static summary = 'Unblock every domain on a running Chrome instance';

  static examples = [
    '<%= config.bin %> chrome blocklist clear',
    '<%= config.bin %> chrome blocklist clear --id <instance-ID>',
  ];

  static flags = {
    ...BaseCommand.baseFlags,
    id: desktopIdFlag('chrome'),
  };

  async run(): Promise<void> {
    const { flags } = await this.parse(ChromeBlocklistClear);
    this.setParsedFlags(flags);
    await this.withAuth(async () => {
      const { id, client } = await this.resolveChromeClient(flags.id);
      const domains = await client.setBlockedDomains([]);
      this.outputResult({ ok: true, instanceId: id, domains }, 'The blocklist is empty');
    });
  }
}
