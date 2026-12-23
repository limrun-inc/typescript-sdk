import { BaseCommand } from '../../base-command';
import { whoAmI } from '../../lib/backend';
import { proxyAddress, proxyTraffic, proxyUsername } from '../../lib/proxy';

export default class ProxyList extends BaseCommand {
  static summary = 'List proxies';
  static description =
    "List the organization's proxies: each one's address, its username if you may change the proxy, what " +
    'it carries (its domains, or all traffic), and how many running instances use it. --json prints the ' +
    'API objects, with IDs and secret IDs. Secret values are never returned.';
  static examples = ['<%= config.bin %> proxy list', '<%= config.bin %> proxy list --json'];

  static flags = { ...BaseCommand.baseFlags };

  async run(): Promise<void> {
    const { flags } = await this.parse(ProxyList);
    this.setParsedFlags(flags);

    await this.withAuth(async () => {
      const organizationId = await whoAmI(this.client);
      const { proxies } = await this.client.proxies.list({ organizationId });
      if (flags.json) {
        this.outputJson(proxies);
        return;
      }
      this.outputTable(
        ['Name', 'Address', 'Username', 'Traffic', 'Instances'],
        proxies.map((proxy) => [
          proxy.name,
          proxyAddress(proxy.url),
          proxyUsername(proxy),
          proxyTraffic(proxy.domains),
          String(proxy.instances.length),
        ]),
      );
    });
  }
}
