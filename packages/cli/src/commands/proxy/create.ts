import { Args, Flags } from '@oclif/core';
import { BaseCommand } from '../../base-command';
import { whoAmI } from '../../lib/backend';
import {
  allTrafficNote,
  checkProxyName,
  checkProxyUrl,
  checkProxyUsername,
  instancePlaceholder,
  parseProxyDomains,
  takesAllTraffic,
} from '../../lib/proxy';
import { secretTarget } from '../../lib/secret-input';

export default class ProxyCreate extends BaseCommand {
  static summary = 'Save a proxy that instances send chosen domains, or all traffic, through';
  static description =
    'Save your own forward proxy, such as a residential proxy provider, so Android and macOS instances ' +
    'created with --proxy <name> reach the domains you choose from its address. Everything else leaves ' +
    'as usual. With --all-traffic, a macOS instance sends everything through the proxy; an Android ' +
    'instance cannot use such a proxy. iOS instances cannot use a proxy of your own yet. The password is never given here: save it with lim secret create and ' +
    'lim secret write, and name that secret with --password-secret. It never enters an instance. ' +
    'Needs read permission on each secret it names.';
  static examples = [
    '<%= config.bin %> proxy create residential --url https://gate.example.com:7000 --username "acct-session-{instance}" --password-secret provider/password --domain example.com --domain "*.example.org"',
    '<%= config.bin %> proxy create residential --url https://gate.example.com:7000 --username-secret provider/username --domain example.com',
    '<%= config.bin %> proxy create everything --url https://gate.example.com:7000 --username acct --password-secret provider/password --all-traffic',
  ];

  static args = {
    name: Args.string({
      description:
        'Proxy name that instances use with --proxy: lowercase letters, digits and dashes, at most 63 ' +
        'characters. It cannot be changed later.',
      required: true,
    }),
  };

  static flags = {
    ...BaseCommand.baseFlags,
    url: Flags.string({
      description: "The proxy's address as https://host:port. Only https is accepted.",
      required: true,
    }),
    username: Flags.string({
      description:
        `The proxy username, stored as written and shown to those who may change the proxy. Put ` +
        `${instancePlaceholder} where your provider expects a session ID, and each instance gets its own session.`,
      exactlyOne: ['username', 'username-secret'],
      dependsOn: ['password-secret'],
    }),
    'username-secret': Flags.string({
      description:
        'A secret that holds the proxy username, by ID or exact name, for a provider whose username is ' +
        `itself a key. ${instancePlaceholder} in its value works as in --username.`,
      exactlyOne: ['username', 'username-secret'],
    }),
    'password-secret': Flags.string({
      description:
        'A secret that holds the proxy password, by ID or exact name. Leave it out, with ' +
        '--username-secret, for a provider that takes only a username.',
    }),
    domain: Flags.string({
      description: 'A domain to send through the proxy, exact or as a *. wildcard. Repeat for more.',
      multiple: true,
      exactlyOne: ['domain', 'all-traffic'],
    }),
    'all-traffic': Flags.boolean({
      description: `Send all traffic through the proxy. macOS instances only. ${allTrafficNote}`,
      exactlyOne: ['domain', 'all-traffic'],
    }),
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(ProxyCreate);
    this.setParsedFlags(flags);
    const name = checkProxyName(args.name);
    const domains = parseProxyDomains(flags.domain, flags['all-traffic'] ?? false);
    const body = {
      name,
      url: checkProxyUrl(flags.url),
      ...(flags.username !== undefined && { username: checkProxyUsername(flags.username) }),
      ...(flags['username-secret'] !== undefined && {
        usernameSecret: secretTarget(flags['username-secret']),
      }),
      ...(flags['password-secret'] !== undefined && {
        passwordSecret: secretTarget(flags['password-secret']),
      }),
      domains,
    };

    await this.withAuth(async () => {
      const organizationId = await whoAmI(this.client);
      const proxy = await this.client.proxies.create(body, { organizationId });
      if (flags.json) {
        this.outputJson(proxy);
        return;
      }
      if (flags.quiet) {
        this.output(proxy.id);
        return;
      }
      const all = takesAllTraffic(domains);
      this.output(
        [
          `Created proxy ${name}.`,
          '',
          'Start an instance that uses it:',
          '',
          `  lim ${all ? 'macos' : 'android'} create --proxy ${name}`,
          '',
          all ? allTrafficNote : (
            `${domains.join(', ')} ${domains.length === 1 ? 'leaves' : 'leave'} through the proxy; ` +
            'everything else leaves as usual.'
          ),
        ].join('\n'),
      );
    });
  }
}
