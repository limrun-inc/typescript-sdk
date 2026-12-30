import { Args, Flags } from '@oclif/core';
import { BaseCommand } from '../../base-command';
import { whoAmI } from '../../lib/backend';
import {
  allTrafficNote,
  checkProxyUrl,
  checkProxyUsername,
  findProxy,
  parseProxyDomains,
  sameProxyHost,
} from '../../lib/proxy';
import { secretTarget } from '../../lib/secret-input';

export default class ProxyUpdate extends BaseCommand {
  static summary = "Change a proxy's domains, address, username or secrets";
  static description =
    'Change a saved proxy. Only what you pass changes. --domain replaces all its domains: a domain ' +
    'added here applies to instances created from now on; a domain removed here stops working for ' +
    'running instances too. --url cannot move a proxy to another host: create a new proxy for that. ' +
    'To change the password, write a new value to its secret with lim secret write, or name another ' +
    'secret with --password-secret.';
  static examples = [
    '<%= config.bin %> proxy update residential --domain example.com --domain "*.example.org"',
    '<%= config.bin %> proxy update residential --username-secret provider/username',
    '<%= config.bin %> proxy update residential --all-traffic',
  ];

  static args = {
    name: Args.string({ description: 'Name of the proxy to change.', required: true }),
  };

  static flags = {
    ...BaseCommand.baseFlags,
    url: Flags.string({ description: "The proxy's new address as https://host:port, on the same host." }),
    username: Flags.string({
      description: 'The new proxy username. Replaces a username secret if the proxy had one.',
      exclusive: ['username-secret'],
    }),
    'username-secret': Flags.string({
      description: 'A secret that holds the proxy username, by ID or exact name. Replaces the username.',
      exclusive: ['username'],
    }),
    'password-secret': Flags.string({
      description: 'A secret that holds the proxy password, by ID or exact name.',
    }),
    domain: Flags.string({
      description:
        'A domain to send through the proxy. Repeat to list every domain; the list replaces the current one.',
      multiple: true,
      exclusive: ['all-traffic'],
    }),
    'all-traffic': Flags.boolean({
      description: `Send all traffic through the proxy. An iOS simulator sends its proxy-aware HTTP(S). ${allTrafficNote}`,
      exclusive: ['domain'],
    }),
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(ProxyUpdate);
    this.setParsedFlags(flags);
    const all = flags['all-traffic'] ?? false;
    const domains = all || flags.domain !== undefined ? parseProxyDomains(flags.domain, all) : undefined;
    const body = {
      ...(flags.url !== undefined && { url: checkProxyUrl(flags.url) }),
      ...(flags.username !== undefined && { username: checkProxyUsername(flags.username) }),
      ...(flags['username-secret'] !== undefined && {
        usernameSecret: secretTarget(flags['username-secret']),
      }),
      ...(flags['password-secret'] !== undefined && {
        passwordSecret: secretTarget(flags['password-secret']),
      }),
      ...(domains && { domains }),
    };
    if (Object.keys(body).length === 0) {
      this.error(
        'Nothing to change. Pass --domain, --all-traffic, --url, --username, --username-secret or --password-secret.',
      );
    }

    await this.withAuth(async () => {
      const organizationId = await whoAmI(this.client);
      const proxy = await findProxy(this.client, organizationId, args.name);
      // The saved secrets belong to the host they were saved for.
      if (body.url && !sameProxyHost(body.url, proxy.url)) {
        this.error(
          'To use another proxy host, create a new proxy. Changing the host here would send the saved ' +
            'credentials to it.',
        );
      }
      const updated = await this.client.proxies.update(proxy.id, body, { organizationId });
      if (flags.json) {
        this.outputJson(updated);
        return;
      }
      this.output(
        `Updated proxy ${args.name}.` +
          (domains ?
            ' Added domains apply to new instances; removed ones stop working for running instances too.'
          : ''),
      );
    });
  }
}
