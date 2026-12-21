import { Flags } from '@oclif/core';
import { type ChromeInstanceCreateParams } from '@limrun/api/resources/chrome-instances';
import { BaseCommand } from '../../base-command';
import { openInBrowser } from '../../lib/browser';
import { chromeCdpUrl } from '../../lib/chrome-cdp';
import { createdInstanceOutput } from '../../lib/create-output';
import { delegatedPermissionsFromFlags } from '../../lib/delegated-permissions';
import { registerCreatedInstance } from '../../lib/config';
import { parseLabels } from '../../lib/formatting';
import { managedProxyFlagHelp, proxyMismatch, requestedProxy, savedProxyNames } from '../../lib/proxy';
import { assertDistinctHeaderNames, parseHeaderSecrets, parseTunnelHeaders } from '../../lib/tunnel-headers';

export default class ChromeCreate extends BaseCommand {
  static summary = 'Create a new Chrome instance';
  static description =
    'Create a Chrome browser in the cloud and wait until it is ready. Drive it by connecting a Chrome DevTools ' +
    'Protocol client, such as Playwright or Puppeteer, to the CDP URL with the instance token as a Bearer ' +
    'Authorization header. The token is status.token in the --json output. The Console URL shows the browser ' +
    'live, so a person can watch or take over.';

  static examples = [
    '<%= config.bin %> chrome create',
    '<%= config.bin %> chrome create --json',
    '<%= config.bin %> chrome create --no-open',
    '<%= config.bin %> chrome create --jurisdiction eu',
    '<%= config.bin %> chrome create --label env=dev --display-name checkout-test --inactivity-timeout 10m',
    '<%= config.bin %> chrome create --name team/preview --reuse-if-exists',
    '<%= config.bin %> chrome create --proxy managed',
    '<%= config.bin %> chrome create --proxy my-proxy',
    '<%= config.bin %> chrome create --tunnel staging',
    "<%= config.bin %> chrome create --tunnel staging --tunnel-header 'X-Run-Id: run-4812'",
    "<%= config.bin %> chrome create --tunnel staging --tunnel-header-from-secret 'Authorization=name/proxy-key'",
  ];

  static flags = {
    ...BaseCommand.baseFlags,
    ...BaseCommand.permissionFlags,
    name: Flags.string({
      description:
        'Immutable name that works like a folder path, for example team/preview. A permission can target the ' +
        'name or a folder it lies in. Default: the instance ID inside your default folder',
    }),
    'display-name': Flags.string({
      description: 'Human-friendly display name shown in listings',
    }),
    jurisdiction: Flags.string({
      description:
        'Jurisdiction the instance must be created in. Creation fails when no region in the jurisdiction has capacity.',
      options: ['us', 'eu'],
    }),
    'hard-timeout': Flags.string({
      description: "Hard timeout (e.g. 1m, 10m, 3h). Default: the organization's Chrome default",
    }),
    'inactivity-timeout': Flags.string({
      description: "Inactivity timeout (e.g. 1m, 10m, 3h). Default: the organization's Chrome default",
    }),
    tunnel: Flags.string({
      description:
        'Name of a private tunnel, created in the console (Network) and run with lim tunnel run, that the ' +
        'instance must attach to before it becomes ready.',
      exclusive: ['proxy', 'residential-proxy'],
    }),
    proxy: Flags.string({
      description:
        'A proxy for the instance, fixed for its whole life: managed for the residential proxy that ' +
        'Limrun runs, or the name of a proxy of your own, created with lim proxy create. The browser ' +
        "sends a saved proxy's domains through it. Managed, and a proxy saved with --all-traffic, carry " +
        'every request it makes, and WebRTC then sends no UDP outside the proxy. If the proxy fails, ' +
        'those requests fail: nothing leaves directly. A DevTools script cannot give a browser context ' +
        'a proxy of its own. Limrun enables managed per organization. A saved proxy that is itself ' +
        'named managed keeps that name. An instance takes a private tunnel or a proxy, not both. ' +
        '--reuse-if-exists returns only an instance on the same proxy with the same domains.',
      exclusive: ['tunnel', 'residential-proxy'],
    }),
    'residential-proxy': Flags.boolean({
      description: managedProxyFlagHelp.residential,
      default: false,
      exclusive: ['tunnel', 'proxy'],
    }),
    'proxy-country': Flags.string({ description: managedProxyFlagHelp.country, exclusive: ['tunnel'] }),
    'tunnel-header': Flags.string({
      description:
        "HTTP header, as 'Name: value', that the instance adds to every inspected request it sends " +
        'through a tunnel, next to Limrun-Instance-Id. Repeat to add more.',
      multiple: true,
    }),
    'tunnel-header-from-secret': Flags.string({
      description:
        "HTTP header, as 'Name=name/<secret>', whose value the instance reads from an organization secret " +
        'and adds to every inspected request it sends through a tunnel. The instance role is granted read on ' +
        'the secret. Repeat to add more.',
      multiple: true,
    }),
    label: Flags.string({
      description: 'Metadata label in key=value format. Repeat to attach multiple labels.',
      multiple: true,
    }),
    open: Flags.boolean({
      description: 'Open the Console URL in your browser once the instance is ready. Use --no-open to skip.',
      default: true,
      allowNo: true,
    }),
    'reuse-if-exists': Flags.boolean({
      description:
        'Return a running instance with the same --name, or whose labels exactly match --label, instead of ' +
        'creating one; needs --name or at least one --label',
      default: false,
    }),
  };

  async run(): Promise<void> {
    const { flags } = await this.parse(ChromeCreate);
    this.setParsedFlags(flags);
    // Parsed before the instance is created so a bad header fails before billing.
    let tunnelHeaders: Record<string, string> | undefined;
    let tunnelHeadersFromSecret: Record<string, string> | undefined;
    try {
      tunnelHeaders = parseTunnelHeaders(flags['tunnel-header']);
      tunnelHeadersFromSecret = parseHeaderSecrets(
        flags['tunnel-header-from-secret'],
        '--tunnel-header-from-secret',
      );
      assertDistinctHeaderNames(
        tunnelHeaders,
        '--tunnel-header',
        tunnelHeadersFromSecret,
        '--tunnel-header-from-secret',
      );
    } catch (error) {
      this.error(error instanceof Error ? error.message : String(error));
    }

    await this.withAuth(async () => {
      const labels = parseLabels(flags.label);
      const metadata = {
        ...(flags.name && { name: flags.name }),
        ...(flags['display-name'] && { displayName: flags['display-name'] }),
        ...(labels && { labels }),
      };
      const proxy = await requestedProxy(flags, () => savedProxyNames(this.client));
      if (proxy.note) this.info(proxy.note);
      const params: ChromeInstanceCreateParams = {
        wait: true,
        reuseIfExists: flags['reuse-if-exists'] || undefined,
        spec: {
          role: { permissions: delegatedPermissionsFromFlags(flags) ?? [] },
          ...(flags.jurisdiction && { jurisdiction: flags.jurisdiction as 'us' | 'eu' }),
          ...(flags['hard-timeout'] && { hardTimeout: flags['hard-timeout'] }),
          ...(flags['inactivity-timeout'] && { inactivityTimeout: flags['inactivity-timeout'] }),
          ...(flags.tunnel && { tunnel: flags.tunnel }),
          ...(proxy.proxy && { proxy: proxy.proxy }),
          ...(tunnelHeaders && { tunnelHeaders }),
          ...(tunnelHeadersFromSecret && { tunnelHeadersFromSecret }),
        },
        ...(Object.keys(metadata).length > 0 && { metadata }),
      };
      const instance = await this.client.chromeInstances.create(params);
      const mismatch = proxyMismatch('chrome', instance, proxy.proxy, proxy.country);
      if (mismatch) this.error(mismatch);
      registerCreatedInstance(instance);
      const id = instance.metadata.id;
      const cdpUrl = chromeCdpUrl(instance.status.apiUrl);
      const consoleUrl = this.consoleStreamUrl(id);

      if (flags.open && !this.shouldSuppressInfo()) {
        if (await openInBrowser(consoleUrl)) {
          this.info('Opened the console in your browser.');
        }
      }

      if (flags.json) {
        this.outputJson({ ...createdInstanceOutput(instance, consoleUrl), ...(cdpUrl && { cdpUrl }) });
        return;
      }
      this.output(`Created Chrome instance: ${id}`);
      this.output(`Console URL: ${consoleUrl}`);
      if (cdpUrl) this.output(`CDP URL: ${cdpUrl}`);
      this.output(`Region: ${instance.spec.region}`);
      this.output(`Get its token with: lim chrome get ${id} --json`);
      this.output(`Delete with: lim chrome delete ${id}`);
    });
  }
}
