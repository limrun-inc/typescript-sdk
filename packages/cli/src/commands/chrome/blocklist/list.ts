import { BaseCommand } from '../../../base-command';
import { desktopIdFlag } from '../../../lib/desktop-platform';

export default class ChromeBlocklistList extends BaseCommand {
  static summary = 'List the domains blocked on a running Chrome instance';

  static examples = [
    '<%= config.bin %> chrome blocklist list',
    '<%= config.bin %> chrome blocklist list --id <instance-ID> --json',
  ];

  static flags = {
    ...BaseCommand.baseFlags,
    id: desktopIdFlag('chrome'),
  };

  async run(): Promise<void> {
    const { flags } = await this.parse(ChromeBlocklistList);
    this.setParsedFlags(flags);
    await this.withAuth(async () => {
      const { id, client } = await this.resolveChromeClient(flags.id);
      const domains = await client.getBlockedDomains();
      this.outputResult(
        { instanceId: id, domains },
        domains.length === 0 ? 'The blocklist is empty' : domains.join('\n'),
      );
    });
  }
}
