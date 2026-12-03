import { Flags } from '@oclif/core';
import { type MacosInstanceCreateParams } from '@limrun/api/resources/macos-instances';
import type { MacosEgressHeaders } from '@limrun/api';
import { BaseCommand } from '../../base-command';
import { openInBrowser } from '../../lib/browser';
import { createdInstanceOutput } from '../../lib/create-output';
import { delegatedPermissionsFromFlags } from '../../lib/delegated-permissions';
import { registerCreatedInstance } from '../../lib/config';
import { parseLabels } from '../../lib/formatting';
import { parseSnapshotConfig } from '../../lib/cache';
import { macosSnapshotPermissions, restoreMacosSnapshot } from '../../lib/macos-snapshot';
import { macosSnapshotFlags } from '../../lib/cache-flags';
import { startPersistedCaptures } from '../../lib/session-captures';
import { parseDurationSeconds } from '../../lib/duration';
import { assertDistinctHeaderNames, parseHeaderSecrets, parseTunnelHeaders } from '../../lib/tunnel-headers';
import { macAppDownload, uploadMacApp } from '../../lib/mac-app-upload';
import {
  EGRESS_HEADERS_LABEL,
  egressHeadersLabelValue,
  setEgressHeadersWithRetry,
} from '../../lib/macos-egress-headers';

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
    '<%= config.bin %> macos create --tunnel staging',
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
    ...macosSnapshotFlags,
    'display-name': Flags.string({
      description: 'Human-friendly display name shown in listings and the console',
    }),
    jurisdiction: Flags.string({
      description:
        'Jurisdiction the instance must be created in. Creation fails when no region in the jurisdiction has capacity.',
      options: ['us', 'eu', 'as'],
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
    // A macOS snapshot is an asset: the instance's role grants it, and the CLI restores it once the
    // instance is ready and names the key the instance saves under at termination.
    const snapshot = parseSnapshotConfig({
      'snapshot-key': flags['snapshot-key'],
      'snapshot-restore-keys': flags['snapshot-restore-keys'],
    });
    if (snapshot && flags['reuse-if-exists']) {
      this.info('A reused instance keeps the permissions it was created with.');
    }
    const wantsCaptures = flags.record || Boolean(flags['app-logs']) || flags.events || flags.perf;
    // Parsed before the instance is created so a bad TTL or header fails before billing.
    const captureTtlSeconds = wantsCaptures ? parseDurationSeconds(flags['persist-ttl']) : 0;
    let tunnelHeaders: Record<string, string> | undefined;
    let tunnelHeadersFromSecret: Record<string, string> | undefined;
    // Sent to the instance once it is ready; the create spec has no egress headers.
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
          ...(egressHeaderValues && { headers: egressHeaderValues }),
          ...(egressHeadersFromSecret && { headersFromSecret: egressHeadersFromSecret }),
        };
      }
    } catch (error) {
      this.error(error instanceof Error ? error.message : String(error));
    }

    await this.withAuth(async () => {
      // Folding the egress set into the labels keeps --reuse-if-exists from returning an instance
      // set up for other domains or headers.
      const labels =
        egressHeaders ?
          { ...parseLabels(flags.label), [EGRESS_HEADERS_LABEL]: egressHeadersLabelValue(egressHeaders) }
        : parseLabels(flags.label);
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
        await macAppDownload(this.client, name);
        apps.push({ name });
      }
      for (const url of flags['install-url'] ?? []) apps.push({ url });
      for (const file of flags.install ?? []) {
        const asset = await uploadMacApp(this.client, file, flags['asset-ttl'], (line) => this.info(line));
        apps.push({ name: asset.name });
      }
      const launchMode = flags['launch-mode'] as 'ForegroundIfRunning' | 'RelaunchIfRunning' | undefined;
      const params: MacosInstanceCreateParams = {
        wait: true,
        reuseIfExists: flags['reuse-if-exists'] || undefined,
        spec: {
          role: {
            permissions: [
              ...(delegatedPermissions ?? []),
              ...(snapshot ? macosSnapshotPermissions(snapshot) : []),
            ],
          },
          ...(flags.jurisdiction && { jurisdiction: flags.jurisdiction as 'us' | 'eu' | 'as' }),
          ...(flags['hard-timeout'] && { hardTimeout: flags['hard-timeout'] }),
          ...(flags['inactivity-timeout'] && { inactivityTimeout: flags['inactivity-timeout'] }),
          ...(flags.tunnel && { tunnel: flags.tunnel }),
          ...(tunnelHeaders && { tunnelHeaders }),
          ...(tunnelHeadersFromSecret && { tunnelHeadersFromSecret }),
        },
        ...(Object.keys(metadata).length > 0 && { metadata }),
      };
      const instance = await this.client.macosInstances.create(params);
      const consoleUrl = this.consoleStreamUrl(instance.metadata.id);
      registerCreatedInstance(instance);

      if (snapshot || wantsCaptures || apps.length > 0 || egressHeaders) {
        const guest = await this.client.macosInstances.createClient({ instance, logLevel: 'none' });
        try {
          // First, so the restore, the installs and every app they open already send the headers.
          if (egressHeaders) {
            try {
              // The set replaces the whole one, so sending it to a reused instance changes nothing.
              await setEgressHeadersWithRetry(guest, egressHeaders, (line) => this.info(line));
            } catch (err) {
              const reason = `Setting the egress headers failed: ${
                err instanceof Error ? err.message : String(err)
              }`;
              // Without its headers the instance is not the one asked for. --reuse-if-exists may have
              // returned one that was already running, which is left as it is.
              if (!flags['reuse-if-exists']) {
                const deleted = await this.client.macosInstances.delete(instance.metadata.id).then(
                  () => true,
                  () => false,
                );
                if (deleted) this.error(`${reason}\nDeleted macOS instance ${instance.metadata.id}.`);
              }
              // The instance runs and bills; say which one, so the caller can use or delete it.
              this.error(
                `${reason}\n` +
                  `macOS instance ${instance.metadata.id} is running: ${consoleUrl}\n` +
                  `Delete it with: lim macos delete ${instance.metadata.id}`,
              );
            }
          }
          // The guest restores at most once: a reused instance that already restored keeps its disk,
          // and the request reports that earlier restore instead of running another.
          if (snapshot) await restoreMacosSnapshot(guest, snapshot, (line) => this.info(line));
          // After the restore, so a restored home folder never replaces the apps.
          for (const app of apps) {
            const label = 'name' in app ? app.name : app.url;
            try {
              const download: { url: string; md5?: string } =
                'name' in app ? await macAppDownload(this.client, app.name) : app;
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
