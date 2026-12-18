import { Flags } from '@oclif/core';
import { type MacosInstance, type MacosInstanceCreateParams } from '@limrun/api/resources/macos-instances';
import { MacosEgressHeadersError, type MacosEgressHeaders } from '@limrun/api';
import { BaseCommand } from '../../base-command';
import { openInBrowser } from '../../lib/browser';
import { createdInstanceOutput } from '../../lib/create-output';
import { delegatedPermissionsFromFlags } from '../../lib/delegated-permissions';
import { registerCreatedInstance } from '../../lib/config';
import { parseLabels } from '../../lib/formatting';
import {
  desktopSnapshotConfig,
  desktopSnapshotFromFlags,
  desktopSnapshotPermissions,
  restoreDesktopSnapshot,
} from '../../lib/desktop-snapshot';
import { desktopSnapshotFlags } from '../../lib/cache-flags';
import { startPersistedCaptures } from '../../lib/session-captures';
import { parseDurationSeconds } from '../../lib/duration';
import { proxyMismatch, requestedProxy, residentialProxyNote, savedProxyNames } from '../../lib/proxy';
import { assertDistinctHeaderNames, parseHeaderSecrets, parseTunnelHeaders } from '../../lib/tunnel-headers';
import { appDownload, uploadApp } from '../../lib/app-upload';

export default class MacosCreate extends BaseCommand {
  static summary = 'Create a new macOS instance';
  static description =
    'Create a macOS virtual machine in the cloud and wait until it is ready. Open it in the console to see and control its desktop.';

  static examples = [
    '<%= config.bin %> macos create',
    '<%= config.bin %> macos create --no-open',
    '<%= config.bin %> macos create --jurisdiction eu',
    '<%= config.bin %> macos create --label env=dev --display-name review-mac --inactivity-timeout 30m',
    '<%= config.bin %> macos create --snapshot-key my-mac --snapshot-restore-keys "my-mac,base-mac"',
    '<%= config.bin %> macos create --snapshot-key my-mac --snapshot-exclude-paths "~/**/node_modules,~/MyApp/build"',
    '<%= config.bin %> macos create --tunnel staging',
    '<%= config.bin %> macos create --proxy managed',
    '<%= config.bin %> macos create --proxy managed --proxy-country DE',
    "<%= config.bin %> macos create --tunnel staging --tunnel-header 'X-Run-Id: run-4812'",
    "<%= config.bin %> macos create --tunnel staging --tunnel-header-from-secret 'Authorization=name/proxy-key'",
    "<%= config.bin %> macos create --egress-domain api.example.com --egress-domain '*.example.net' --egress-header 'X-Run-Id: run-4812'",
    "<%= config.bin %> macos create --egress-domain api.example.com --egress-header-from-secret 'Authorization=name/api-key'",
    '<%= config.bin %> macos create --record --events --perf --persist-ttl 24h',
    '<%= config.bin %> macos create --install-asset preview/my-app/pr-12-macos --launch-mode ForegroundIfRunning',
    '<%= config.bin %> macos create --install ./build/Hello.app --launch-mode RelaunchIfRunning',
  ];

  static flags = {
    ...BaseCommand.baseFlags,
    ...BaseCommand.permissionFlags,
    ...desktopSnapshotFlags('macos'),
    'display-name': Flags.string({
      description: 'Human-friendly display name shown in listings and the console',
    }),
    jurisdiction: Flags.string({
      description:
        'Jurisdiction the instance must be created in. Creation fails when no region in the jurisdiction has capacity.',
      options: ['us', 'eu'],
    }),
    'hard-timeout': Flags.string({
      description: "Hard timeout (e.g. 1m, 10m, 3h). Default: the organization's macOS default",
    }),
    'inactivity-timeout': Flags.string({
      description: "Inactivity timeout (e.g. 1m, 10m, 3h). Default: the organization's macOS default",
    }),
    record: Flags.boolean({
      description:
        'Start a persisted screen recording as soon as the instance is ready. It keeps recording until stopped or the instance terminates; list results with `lim macos recordings`.',
      default: false,
    }),
    'app-logs': Flags.string({
      description:
        "Start a persisted capture of this bundle ID's log as soon as the instance is ready; it records the app whenever it runs. List results with `lim macos app-logs`.",
    }),
    events: Flags.boolean({
      description:
        'Start a persisted event log capture (clicks, scrolls and keys sent to the screen) as soon as the instance is ready. List results with `lim macos events`.',
      default: false,
    }),
    perf: Flags.boolean({
      description:
        'Save the CPU and memory of the running apps, sampled once a second, from the moment the instance is ready. List results with `lim macos perf-captures`; read live figures any time with `lim macos perf`.',
      default: false,
    }),
    'persist-ttl': Flags.string({
      description:
        'How long captures started by --record, --app-logs, --events, and --perf are kept, as a duration like 72h or 90m.',
      default: '72h',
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
        'Limrun runs, or the name of a proxy of your own, created with lim proxy create. The Mac sends ' +
        "a saved proxy's domains through it, and everything through one saved with --all-traffic. " +
        'With managed, sites see a residential address instead of a datacenter one. ' +
        residentialProxyNote +
        ' Limrun enables managed per organization; elsewhere the create is refused. A saved proxy that ' +
        'is itself named managed keeps that name. An instance takes a private tunnel or a proxy, not ' +
        'both. --reuse-if-exists returns only an instance on the same proxy with the same domains.',
      exclusive: ['tunnel', 'residential-proxy'],
    }),
    'proxy-country': Flags.string({
      description:
        'With --proxy managed, the country the proxy exits in, as a two-letter code such as DE. ' +
        'Without it Limrun picks the country closest to the hardware the instance runs on, and get ' +
        'shows which. A country that is not offered there is refused, never replaced by another. ' +
        'It does not apply to a proxy of your own.',
      exclusive: ['tunnel'],
    }),
    'residential-proxy': Flags.boolean({
      description:
        'The residential proxy that Limrun runs, as --proxy managed. Use it when you have saved a ' +
        'proxy of your own under the name managed.',
      default: false,
      exclusive: ['tunnel', 'proxy'],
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
    'egress-domain': Flags.string({
      description:
        'Domain whose requests from the instance carry Limrun-Instance-Id and the --egress-header and ' +
        "--egress-header-from-secret headers, with no tunnel: an exact name, or a '*.' wildcard that covers its " +
        "subdomains but not the name itself. Apps that pin certificates cannot reach it, and a tunnel's domain " +
        'takes precedence. The domains and headers are sent to the instance once it is ready; if it refuses them, ' +
        'it is deleted, unless --reuse-if-exists returned it. The instance is labeled egress-headers=<digest>, so ' +
        '--reuse-if-exists returns only one with the same domains and header names. Repeat to add more.',
      multiple: true,
    }),
    'egress-header': Flags.string({
      description:
        "HTTP header, as 'Name: value', that the instance adds to its own requests to the --egress-domain domains. " +
        'Kept only in its memory, never stored. Repeat to add more.',
      multiple: true,
    }),
    'egress-header-from-secret': Flags.string({
      description:
        "HTTP header, as 'Name=name/<secret>', whose value the instance reads from an organization secret and " +
        'adds to its own requests to the --egress-domain domains. The instance role is granted read on the ' +
        'secret. Repeat to add more.',
      multiple: true,
    }),
    label: Flags.string({
      description: 'Metadata label in key=value format. Repeat to attach multiple labels.',
      multiple: true,
    }),
    'install-asset': Flags.string({
      description:
        'Existing asset name of a Mac app, a tar.gz or zip of one .app, to install into ~/Applications once the instance is ready. Repeat for more.',
      multiple: true,
    }),
    'install-url': Flags.string({
      description:
        'Download URL of a Mac app archive to install before the instance is ready. Repeat for more.',
      multiple: true,
    }),
    install: Flags.string({
      description:
        'Local Mac app, an .app folder or an archive of one, to upload and install once the instance is ready. Repeat for more.',
      multiple: true,
    }),
    'asset-ttl': Flags.string({
      description:
        'Asset time-to-live for files uploaded via --install, as a Go duration (e.g. "24h", min 1m). Defaults to no expiry.',
    }),
    'launch-mode': Flags.string({
      description: 'Open the installed apps once installed. Omit to install them without opening.',
      options: ['ForegroundIfRunning', 'RelaunchIfRunning'],
    }),
    open: Flags.boolean({
      description: 'Open the Console URL in your browser once the instance is ready. Use --no-open to skip.',
      default: true,
      allowNo: true,
    }),
    'reuse-if-exists': Flags.boolean({
      description:
        'Return a running instance whose labels exactly match --label instead of creating one; ' +
        'needs at least one --label, and the instance keeps its permissions',
      default: false,
    }),
  };

  async run(): Promise<void> {
    const { flags } = await this.parse(MacosCreate);
    this.setParsedFlags(flags);
    // A macOS snapshot is an asset: the instance's role grants it, and the create records its keys.
    // The CLI starts the restore once the instance is ready and names the keys again, which is all
    // an instance from before create took them goes by.
    const snapshot = desktopSnapshotFromFlags(flags);
    if (snapshot && flags['reuse-if-exists']) {
      this.info('A reused instance keeps the permissions it was created with.');
    }
    const wantsCaptures = flags.record || Boolean(flags['app-logs']) || flags.events || flags.perf;
    // Parsed before the instance is created so a bad TTL or header fails before billing.
    const captureTtlSeconds = wantsCaptures ? parseDurationSeconds(flags['persist-ttl']) : 0;
    let tunnelHeaders: Record<string, string> | undefined;
    let tunnelHeadersFromSecret: Record<string, string> | undefined;
    let egressHeaders: MacosEgressHeaders | undefined;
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
      const egressDomains = flags['egress-domain'] ?? [];
      const egressHeaderValues = parseTunnelHeaders(flags['egress-header'], '--egress-header');
      const egressHeadersFromSecret = parseHeaderSecrets(
        flags['egress-header-from-secret'],
        '--egress-header-from-secret',
      );
      if ((egressHeaderValues || egressHeadersFromSecret) && egressDomains.length === 0) {
        throw new Error(
          `${
            egressHeaderValues ? '--egress-header' : '--egress-header-from-secret'
          } needs at least one --egress-domain.`,
        );
      }
      assertDistinctHeaderNames(
        egressHeaderValues,
        '--egress-header',
        egressHeadersFromSecret,
        '--egress-header-from-secret',
      );
      if (egressDomains.length > 0) {
        egressHeaders = {
          domains: egressDomains,
          ...(egressHeaderValues && { values: egressHeaderValues }),
          ...(egressHeadersFromSecret && { fromSecret: egressHeadersFromSecret }),
        };
      }
    } catch (error) {
      this.error(error instanceof Error ? error.message : String(error));
    }

    await this.withAuth(async () => {
      const labels = parseLabels(flags.label);
      const metadata = {
        ...(flags['display-name'] && { displayName: flags['display-name'] }),
        ...(labels && { labels }),
      };
      const delegatedPermissions = delegatedPermissionsFromFlags(this.parsedFlags ?? {});
      // Apps install over the instance's appInstallation message once it is ready. A named or uploaded
      // app is checked here, before the instance exists, so a missing one fails before billing; its
      // signed URL is fetched again just before the install, since boot and a restore can outlast it.
      // The instance needs no read grant either way.
      const apps: Array<{ name: string } | { url: string }> = [];
      for (const name of flags['install-asset'] ?? []) {
        await appDownload(this.client, name);
        apps.push({ name });
      }
      for (const url of flags['install-url'] ?? []) apps.push({ url });
      for (const file of flags.install ?? []) {
        const asset = await uploadApp(this.client, file, flags['asset-ttl'], (line) => this.info(line));
        apps.push({ name: asset.name });
      }
      const launchMode = flags['launch-mode'] as 'ForegroundIfRunning' | 'RelaunchIfRunning' | undefined;
      const requested = await requestedProxy(flags, () => savedProxyNames(this.client));
      if (requested.note) this.info(requested.note);
      const params: MacosInstanceCreateParams = {
        wait: true,
        reuseIfExists: flags['reuse-if-exists'] || undefined,
        spec: {
          role: {
            permissions: [
              ...(delegatedPermissions ?? []),
              ...(snapshot ? desktopSnapshotPermissions(snapshot) : []),
            ],
          },
          ...(snapshot && { snapshot: desktopSnapshotConfig(snapshot) }),
          ...(flags.jurisdiction && { jurisdiction: flags.jurisdiction as 'us' | 'eu' }),
          ...(flags['hard-timeout'] && { hardTimeout: flags['hard-timeout'] }),
          ...(flags['inactivity-timeout'] && { inactivityTimeout: flags['inactivity-timeout'] }),
          ...(flags.tunnel && { tunnel: flags.tunnel }),
          ...(requested.proxy && { proxy: requested.proxy }),
          ...(tunnelHeaders && { tunnelHeaders }),
          ...(tunnelHeadersFromSecret && { tunnelHeadersFromSecret }),
          // The SDK sends these to the ready instance, before create returns, and labels the
          // instance so --reuse-if-exists returns only one with the same egress settings.
          ...(egressHeaders && { egress: { headers: egressHeaders } }),
        },
        ...(Object.keys(metadata).length > 0 && { metadata }),
      };
      let instance: MacosInstance;
      try {
        instance = await this.client.macosInstances.create(params);
      } catch (err) {
        if (!(err instanceof MacosEgressHeadersError) || err.deleted) throw err;
        // The instance runs and bills; say which one, so the caller can use or delete it.
        const id = err.instance.metadata.id;
        this.error(
          `${err.cause instanceof Error ? err.cause.message : String(err.cause)}\n` +
            `macOS instance ${id} is running: ${this.consoleStreamUrl(id)}\n` +
            `Delete it with: lim macos delete ${id}`,
        );
      }
      const mismatch = proxyMismatch('macos', instance, requested.proxy, requested.country);
      if (mismatch) this.error(mismatch);
      const consoleUrl = this.consoleStreamUrl(instance.metadata.id);
      registerCreatedInstance(instance);

      if (snapshot || wantsCaptures || apps.length > 0) {
        const guest = await this.client.macosInstances.createClient({ instance, logLevel: 'none' });
        try {
          // The guest restores at most once: a reused instance that already restored keeps its disk,
          // and the request reports that earlier restore instead of running another.
          if (snapshot) {
            try {
              await restoreDesktopSnapshot(
                'macos',
                guest,
                snapshot,
                (line) => this.info(line),
                (line) => this.warn(line),
              );
            } catch (err) {
              // A restore that may still run must not race the apps, so the setup stops here.
              this.error(
                `Disk snapshot restore failed: ${err instanceof Error ? err.message : String(err)}\n` +
                  `macOS instance ${instance.metadata.id} is running: ${consoleUrl}\n` +
                  `Delete it with: lim macos delete ${instance.metadata.id}`,
              );
            }
          }
          // After the restore, so a restored home folder never replaces the apps.
          for (const app of apps) {
            const label = 'name' in app ? app.name : app.url;
            try {
              const download: { url: string; md5?: string } =
                'name' in app ? await appDownload(this.client, app.name) : app;
              const installed = await guest.installApp(download.url, {
                ...(download.md5 && { md5: download.md5 }),
                ...(launchMode && { launchMode }),
              });
              this.info(`Installed ${installed.bundleId}.`);
            } catch (err) {
              // The instance runs and bills; say which one, so the caller can use or delete it.
              this.error(
                `Installing ${label} failed: ${err instanceof Error ? err.message : String(err)}\n` +
                  `macOS instance ${instance.metadata.id} is running: ${consoleUrl}\n` +
                  `Delete it with: lim macos delete ${instance.metadata.id}`,
              );
            }
          }
          if (wantsCaptures) {
            const started = await startPersistedCaptures(guest, {
              record: flags.record,
              appLogsBundleId: flags['app-logs'],
              events: flags.events,
              ttlSeconds: captureTtlSeconds,
            });
            if (flags.perf) {
              await guest.startPerformanceCapture({ ttlSeconds: captureTtlSeconds });
              started.push('performance capture');
            }
            for (const capture of started) {
              this.info(`Started persisted ${capture} (kept for ${flags['persist-ttl']}).`);
            }
          }
        } finally {
          guest.disconnect();
        }
      }

      if (flags.open && !this.shouldSuppressInfo()) {
        if (await openInBrowser(consoleUrl)) {
          this.info('Opened the console in your browser.');
        }
      }

      if (flags.json) {
        this.outputJson(createdInstanceOutput(instance, consoleUrl));
        return;
      }
      this.output(`Created macOS instance: ${instance.metadata.id}`);
      this.output(`Console URL: ${consoleUrl}`);
      this.output(`Region: ${instance.spec.region}`);
      this.output(`Delete with: lim macos delete ${instance.metadata.id}`);
    });
  }
}
