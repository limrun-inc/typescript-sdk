import { BaseCommand } from '../../../base-command';
import { addToBlocklist } from '../../../lib/blocklist';
import { desktopIdFlag } from '../../../lib/desktop-platform';

export default class ChromeBlocklistAdd extends BaseCommand {
  static summary = 'Block domains on a running Chrome instance';
  static description =
    'The browser cannot reach a blocked domain, for pages and everything they load. Each entry is an exact ' +
    'name, or a *. wildcard that covers every subdomain but not the name itself, so blocking a whole site ' +
    'takes both example.com and "*.example.com". Quote wildcards so the shell does not expand them. ' +
    'Connections the browser already holds stay open until it reconnects.';

  static examples = [
    "<%= config.bin %> chrome blocklist add facebook.com '*.facebook.com'",
    '<%= config.bin %> chrome blocklist add instagram.com --id <instance-ID>',
  ];

  static strict = false;

  static flags = {
    ...BaseCommand.baseFlags,
    id: desktopIdFlag('chrome'),
  };

  async run(): Promise<void> {
    const { argv, flags } = await this.parse(ChromeBlocklistAdd);
    this.setParsedFlags(flags);
    const names = argv as string[];
    if (names.length === 0) {
      this.error('Name at least one domain to block.');
    }
    await this.withAuth(async () => {
      const { id, client } = await this.resolveChromeClient(flags.id);
      const domains = await client.setBlockedDomains(addToBlocklist(await client.getBlockedDomains(), names));
      this.outputResult({ ok: true, instanceId: id, domains }, `Blocklist: ${domains.join(', ')}`);
    });
  }
}
