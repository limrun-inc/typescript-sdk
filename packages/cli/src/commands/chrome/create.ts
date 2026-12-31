import * as fs from 'fs';
import * as path from 'path';
import { Flags } from '@oclif/core';
import { type ChromeInstanceCreateParams } from '@limrun/api/resources/chrome-instances';
import { BaseCommand } from '../../base-command';
import { openInBrowser } from '../../lib/browser';
import { chromeCdpUrl } from '../../lib/chrome-cdp';
import { createdInstanceOutput } from '../../lib/create-output';
import { delegatedPermissionsFromFlags } from '../../lib/delegated-permissions';
import { desktopSnapshotFromFlags, desktopSnapshotPermissions } from '../../lib/desktop-snapshot';
import { registerCreatedInstance } from '../../lib/config';
import { labelsAndReuse } from '../../lib/labels';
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
    "<%= config.bin %> chrome create --blocked-domain facebook.com --blocked-domain '*.facebook.com'",
    '<%= config.bin %> chrome create --screen 1920x1080 --locale de-DE --timezone Europe/Berlin',
    '<%= config.bin %> chrome create --install-extension ./my-extension.zip',
    '<%= config.bin %> chrome create --stealth',
    '<%= config.bin %> chrome create --stealth --proxy-country DE',
    '<%= config.bin %> chrome create --proxy managed',
    '<%= config.bin %> chrome create --proxy my-proxy',
    '<%= config.bin %> chrome create --tunnel staging',
    "<%= config.bin %> chrome create --tunnel staging --tunnel-header 'X-Run-Id: run-4812'",
    "<%= config.bin %> chrome create --tunnel staging --tunnel-header-from-secret 'Authorization=name/proxy-key'",
    '<%= config.bin %> chrome create --snapshot-key logged-in',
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
      exclusive: ['proxy', 'residential-proxy', 'stealth'],
    }),
    'solve-captchas': Flags.boolean({
      description:
        'Automatically interact with supported CAPTCHA challenges. Sends challenge images to DeepInfra ' +
        'when recognition is needed. Customer input takes priority. Disabled by default.',
      default: false,
    }),
    stealth: Flags.boolean({
      description:
        'Make websites less likely to block the browser. It uses the residential proxy that Limrun runs, ' +
        'which Limrun enables per organization, and gives the browser the time zone and language of the ' +
        'country the proxy exits in: --proxy-country, or the United States without one. It also hides ' +
        'Playwright and Puppeteer from pages, so their scripts get no console messages or page errors, ' +
        'and page.setContent and exposeFunction do not work. --timezone and --locale override its choice.',
      default: false,
      exclusive: ['tunnel', 'proxy'],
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
      exclusive: ['tunnel', 'residential-proxy', 'stealth'],
    }),
    'residential-proxy': Flags.boolean({
      description: managedProxyFlagHelp.residential,
      default: false,
      exclusive: ['tunnel', 'proxy'],
    }),
    'proxy-country': Flags.string({
      description: `${managedProxyFlagHelp.country} With --stealth it is the United States by default.`,
      exclusive: ['tunnel'],
    }),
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
    'blocked-domain': Flags.string({
      description:
        'Domain the browser cannot reach, set before the instance becomes ready: an exact name, or a quoted ' +
        '"*." wildcard that covers subdomains but not the name itself. Repeat to block more.',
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
    screen: Flags.string({
      description: 'Screen size in pixels as WIDTHxHEIGHT, both even and from 320 to 3840. Default: 1280x800',
    }),
    locale: Flags.string({
      description:
        'Language tag the browser uses for its interface and asks pages for, such as de-DE. Default: en-US',
    }),
    timezone: Flags.string({
      description: 'IANA time zone the browser and its pages run in, such as Europe/Berlin. Default: UTC',
    }),
    'install-extension': Flags.string({
      description:
        'Zip of an unpacked Manifest V3 extension, the folder that holds manifest.json, to upload and load ' +
        'before the instance is ready. Repeat for multiple extensions.',
      multiple: true,
    }),
    'install-extension-asset': Flags.string({
      description: 'Existing asset name of a zipped extension to load. Repeat for multiple assets.',
      multiple: true,
    }),
    'install-extension-url': Flags.string({
      description: 'Download URL of a zipped extension to load. Repeat for multiple URLs.',
      multiple: true,
    }),
    'snapshot-key': Flags.string({
      description:
        'Asset name the browser profile is saved under when the instance terminates, and restored from before it ' +
        'is ready when --snapshot-restore-keys is omitted. The profile keeps cookies, site storage, saved logins ' +
        'and preferences. The instance gets the asset permissions it needs.',
    }),
    'snapshot-restore-keys': Flags.string({
      description:
        'Comma-separated profile asset names to restore from, tried in this order: exact name first, then the ' +
        'newest name starting with it. A profile saved by a later Chromium is skipped for the next key.',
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

    let screen: { width: number; height: number } | undefined;
    if (flags.screen) {
      const match = /^(\d+)x(\d+)$/.exec(flags.screen);
      if (!match) {
        this.error(`--screen ${flags.screen} is not WIDTHxHEIGHT, such as 1920x1080`);
      }
      screen = { width: Number(match[1]), height: Number(match[2]) };
    }
    // A profile is an asset: the instance's role grants it, and the instance restores it before it is
    // ready and saves it when it terminates.
    const snapshot = desktopSnapshotFromFlags({
      'snapshot-key': flags['snapshot-key'],
      'snapshot-restore-keys': flags['snapshot-restore-keys'],
    });
    const { labels, reuseIfExists } = labelsAndReuse(flags, (line) => this.warn(line));
    if (snapshot && reuseIfExists) {
      this.info('A reused instance keeps the profile and permissions it was created with.');
    }
    // Each zip is uploaded as an asset named after its file, so two zips of one name would replace
    // each other and the browser would load one of them twice.
    const extensionNames = new Set<string>();
    for (const file of flags['install-extension'] ?? []) {
      if (fs.statSync(file, { throwIfNoEntry: false })?.isDirectory()) {
        this.error(`${file} is a folder; zip it first, for example: cd ${file} && zip -r ../extension.zip .`);
      }
      const name = path.basename(path.resolve(file));
      if (extensionNames.has(name)) {
        this.error(`Two extensions are named ${name}; rename one of the zips.`);
      }
      extensionNames.add(name);
    }

    await this.withAuth(async () => {
      const initialAssets: NonNullable<ChromeInstanceCreateParams.Spec['initialAssets']> = [];
      for (const file of flags['install-extension'] ?? []) {
        const resolved = path.resolve(file);
        const name = path.basename(resolved);
        this.info(`Uploading ${name}...`);
        const asset = await this.client.assets.getOrUpload({ path: resolved, name });
        initialAssets.push({ kind: 'Extension', source: 'AssetID', assetId: asset.id });
      }
      for (const assetName of flags['install-extension-asset'] ?? []) {
        initialAssets.push({ kind: 'Extension', source: 'AssetName', assetName });
      }
      for (const url of flags['install-extension-url'] ?? []) {
        initialAssets.push({ kind: 'Extension', source: 'URL', url });
      }
      const metadata = {
        ...(flags.name && { name: flags.name }),
        ...(flags['display-name'] && { displayName: flags['display-name'] }),
        ...(labels && { labels }),
      };
      const proxy = await requestedProxy(
        flags.stealth ?
          // Named here too, so a browser that exits elsewhere is caught below.
          { ...flags, 'residential-proxy': true, 'proxy-country': flags['proxy-country'] ?? 'US' }
        : flags,
        () => savedProxyNames(this.client),
      );
      if (proxy.note) this.info(proxy.note);
      const params: ChromeInstanceCreateParams = {
        wait: true,
        reuseIfExists,
        spec: {
          role: {
            permissions: [
              ...(delegatedPermissionsFromFlags(flags) ?? []),
              ...(snapshot ? desktopSnapshotPermissions(snapshot) : []),
            ],
          },
          ...(flags.jurisdiction && { jurisdiction: flags.jurisdiction as 'us' | 'eu' }),
          ...(flags['hard-timeout'] && { hardTimeout: flags['hard-timeout'] }),
          ...(flags['inactivity-timeout'] && { inactivityTimeout: flags['inactivity-timeout'] }),
          ...(screen && { screen }),
          ...(flags.locale && { locale: flags.locale }),
          ...(flags.timezone && { timezone: flags.timezone }),
          ...(initialAssets.length > 0 && { initialAssets }),
          ...(flags.tunnel && { tunnel: flags.tunnel }),
          ...(flags['solve-captchas'] ? { solveCaptchas: true } : {}),
          ...(flags.stealth ? { stealth: true, proxyCountry: proxy.country }
          : proxy.proxy ? { proxy: proxy.proxy }
          : {}),
          ...(flags['blocked-domain'] && { blockedDomains: flags['blocked-domain'] }),
          ...(tunnelHeaders && { tunnelHeaders }),
          ...(tunnelHeadersFromSecret && { tunnelHeadersFromSecret }),
          ...(snapshot && {
            snapshot: {
              ...(snapshot.key && { key: snapshot.key }),
              ...(snapshot.restoreKeys && { restoreKeys: snapshot.restoreKeys }),
            },
          }),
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
      if (this.isQuietEnabled()) {
        this.output(id);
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
