import { BaseCommand } from '../../../base-command';
import { removeFromBlocklist } from '../../../lib/blocklist';
import { desktopIdFlag } from '../../../lib/desktop-platform';

export default class ChromeBlocklistRemove extends BaseCommand {
  static summary = 'Unblock domains on a running Chrome instance';
  static description =
    'Remove entries from the blocklist exactly as they were added: removing example.com leaves ' +
    '"*.example.com" in place. A name the blocklist does not hold is ignored.';

  static examples = [
    "<%= config.bin %> chrome blocklist remove facebook.com '*.facebook.com'",
    '<%= config.bin %> chrome blocklist remove instagram.com --id <instance-ID>',
  ];

  static strict = false;

  static flags = {
    ...BaseCommand.baseFlags,
    id: desktopIdFlag('chrome'),
  };

  async run(): Promise<void> {
    const { argv, flags } = await this.parse(ChromeBlocklistRemove);
    this.setParsedFlags(flags);
    const names = argv as string[];
    if (names.length === 0) {
      this.error('Name at least one domain to unblock, or run `blocklist clear` to unblock everything.');
    }
    await this.withAuth(async () => {
      const { id, client } = await this.resolveChromeClient(flags.id);
      const domains = await client.setBlockedDomains(
        removeFromBlocklist(await client.getBlockedDomains(), names),
      );
      this.outputResult(
        { ok: true, instanceId: id, domains },
        domains.length === 0 ? 'The blocklist is empty' : `Blocklist: ${domains.join(', ')}`,
      );
    });
  }
}
