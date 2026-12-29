import { createdInstanceOutput } from '../../lib/create-output';
import { secretEnvFlags } from '../../lib/secret-env-flags';
import { parseSecretEnv } from '../../lib/secret-env';
import { delegatedPermissionsFromFlags } from '../../lib/delegated-permissions';
import path from 'path';
import { inheritedFlags, startDetached } from '../../lib/detached';
import { Flags } from '@oclif/core';
import { openInBrowser } from '../../lib/browser';
import { BaseCommand } from '../../base-command';
import { parseLabels } from '../../lib/formatting';
import { registerCreatedInstance } from '../../lib/config';
import { resolveAndroidConnection } from '../../lib/instance-client-factory';
import { parseDurationSeconds } from '../../lib/duration';
import { managedProxyFlagHelp, proxyMismatch, requestedProxy, savedProxyNames } from '../../lib/proxy';
import { assertDistinctHeaderNames, parseHeaderSecrets, parseTunnelHeaders } from '../../lib/tunnel-headers';
import { startPersistedCaptures } from '../../lib/session-captures';
import { type AndroidInstanceCreateParams } from '@limrun/api/resources/android-instances';
import { instanceToken } from '@limrun/api/instance-token';

type AndroidModel = NonNullable<AndroidInstanceCreateParams.Spec['model']>;

export function androidDeviceSelection(
  osVersion?: string,
  model?: AndroidModel,
): AndroidInstanceCreateParams.Spec {
  const spec: AndroidInstanceCreateParams.Spec = {};
  if (osVersion) {
    spec.clues = [{ kind: 'OSVersion', osVersion }];
  }
  if (model) {
    spec.model = model;
  }
  return spec;
}

// A missing adb is common on agent machines, and the other android commands do not need it.
const ADB_NOT_FOUND_NOTE = 'adb not found, skipped the ADB tunnel. Other android commands work without it.';

export default class AndroidCreate extends BaseCommand {
  static summary = 'Create a new Android instance';
  static description =
    'Create a new cloud Android instance and optionally connect to it immediately with an ADB tunnel. Use the printed Console URL to open the live device stream in your browser.';

  static examples = [
    '<%= config.bin %> android create',
    '<%= config.bin %> android create --rm --install ./app.apk',
    '<%= config.bin %> android create --install-url https://example.t3.storage.dev/app.apk?...',
    '<%= config.bin %> android create --os-version 15 --model tablet',
    '<%= config.bin %> android create --model foldable',
    '<%= config.bin %> android create --jurisdiction us --label env=dev',
    '<%= config.bin %> android create --tunnel staging',
    "<%= config.bin %> android create --tunnel staging --tunnel-header 'X-Run-Id: run-4812'",
    "<%= config.bin %> android create --tunnel staging --tunnel-header-from-secret 'Authorization=name/proxy-key'",
    "<%= config.bin %> android create --blocked-domain facebook.com --blocked-domain '*.facebook.com'",
    '<%= config.bin %> android create --no-connect',
    '<%= config.bin %> android create --daemon=false',
    '<%= config.bin %> android create --record --events --app-logs com.example.myapp --persist-ttl 24h',
  ];

  static flags = {
    ...BaseCommand.baseFlags,
    ...BaseCommand.permissionFlags,
    ...secretEnvFlags,
    connect: Flags.boolean({
      description: 'Connect to the new instance immediately by starting an ADB tunnel',
      default: true,
      allowNo: true,
    }),
    rm: Flags.boolean({
      description: 'Delete the instance automatically when this CLI process exits',
      default: false,
    }),
    'adb-path': Flags.string({
      description: 'Path to the adb binary used for tunnel-driven workflows',
      default: 'adb',
    }),
    daemon: Flags.boolean({
      description: 'Run the ADB tunnel in the background. Use --daemon=false to keep it in the foreground.',
      default: true,
      allowNo: true,
    }),
    'display-name': Flags.string({
      description: 'Human-friendly display name shown in listings and the console',
    }),
    region: Flags.string({
      description:
        'Deprecated: a region is only a preference and may fall back to other regions when full. Use --jurisdiction to constrain where the instance runs.',
    }),
    jurisdiction: Flags.string({
      description:
        'Jurisdiction the instance must be created in. Unlike --region, this is a hard constraint: creation fails when no region in the jurisdiction has capacity.',
      options: ['us', 'eu'],
    }),
    'os-version': Flags.string({
      description: 'Android OS major version to create (14 to 17)',
      options: ['14', '15', '16', '17'],
    }),
    model: Flags.string({
      description: 'Android device model to create',
      options: ['phone', 'tablet', 'foldable'],
    }),
    'hard-timeout': Flags.string({ description: 'Hard timeout (e.g. 1m, 10m, 3h). Default: no timeout' }),
    'inactivity-timeout': Flags.string({
      description: 'Inactivity timeout (e.g. 1m, 10m, 3h). Default is in organization settings.',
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
        'Limrun runs, or the name of a proxy of your own, created with lim proxy create. The device ' +
        "sends a saved proxy's domains through it. Managed, and a proxy saved with --all-traffic, carry " +
        'every TCP connection it opens to a public IPv4 address; UDP other than DNS is refused, DNS ' +
        'lookups still leave from Limrun, and there is no IPv6. If the proxy fails, those connections ' +
        'fail: nothing leaves directly. Limrun enables managed per organization. A saved proxy that is ' +
        'itself named managed keeps that name. An instance takes a private tunnel or a proxy, not both. ' +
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
    'blocked-domain': Flags.string({
      description:
        'Domain the emulator cannot resolve, set before the instance becomes ready: an exact name, or a quoted ' +
        '"*." wildcard that covers subdomains but not the name itself. Repeat to block more.',
      multiple: true,
    }),
    label: Flags.string({
      description: 'Metadata label in key=value format. Repeat to attach multiple labels.',
      multiple: true,
    }),
    'reuse-if-exists': Flags.boolean({
      description:
        'Return a running instance whose labels exactly match --label instead of creating one; ' +
        'needs at least one --label, and the instance keeps its permissions',
      default: false,
    }),
    'install-asset': Flags.string({
      description: 'Existing asset name to install after creation. Repeat for multiple assets.',
      multiple: true,
    }),
    'install-url': Flags.string({
      description: 'Signed download URL of an app to install after creation. Repeat for multiple URLs.',
      multiple: true,
    }),
    install: Flags.string({
      description:
        'Local app file to upload and install automatically after creation. Repeat for multiple files.',
      multiple: true,
    }),
    'asset-ttl': Flags.string({
      description:
        'Asset time-to-live for files uploaded via --install, as a Go duration (e.g. "24h", min 1m). Does not affect --install-asset. Defaults to no expiry.',
    }),
    open: Flags.boolean({
      description: 'Open the Console URL in your browser once the instance is ready. Use --no-open to skip.',
      default: true,
      allowNo: true,
    }),
    record: Flags.boolean({
      description:
        'Start a persisted session recording as soon as the instance is ready. It keeps recording until stopped or the instance terminates; list results with `lim android recordings`.',
      default: false,
    }),
    'app-logs': Flags.string({
      description:
        'Start a persisted app log capture for this package name as soon as the instance is ready. List results with `lim android app-logs`.',
    }),
    events: Flags.boolean({
      description:
        'Start a persisted event log capture (taps, scrolls, commands) as soon as the instance is ready. List results with `lim android events`.',
      default: false,
    }),
    perf: Flags.boolean({
      description:
        'Save the CPU and memory of the apps you install, sampled once a second, from the moment the instance is ready, and the battery estimate beside them. List results with `lim android perf-captures`, or `lim android perf-captures --battery` for the battery files; read live figures any time with `lim android perf`.',
      default: false,
    }),
    'persist-ttl': Flags.string({
      description:
        'How long captures started by --record, --app-logs, --events, and --perf are kept, as a duration like 72h or 90m.',
      default: '72h',
    }),
  };

  async run(): Promise<void> {
    const { flags } = await this.parse(AndroidCreate);
    if (flags.region) {
      this.warn(
        '--region is deprecated and only a preference; use --jurisdiction to constrain where it runs.',
      );
    }
    this.setParsedFlags(flags);
    const wantsCaptures = flags.record || Boolean(flags['app-logs']) || flags.events || flags.perf;
    // Parsed before the instance is created so a bad TTL or header fails before billing.
    const captureTtlSeconds = wantsCaptures ? parseDurationSeconds(flags['persist-ttl']) : 0;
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
      // Upload local files first. Uploaded files are installed via their
      // signed download URL so the instance can fetch them directly without
      // a server-side name lookup.
      const uploadedAssetUrls: string[] = [];
      if (flags.install) {
        for (const filePath of flags.install) {
          const resolved = path.resolve(filePath);
          const name = path.basename(resolved);
          this.info(`Uploading ${name}...`);
          const asset = await this.client.assets.getOrUpload({
            path: resolved,
            name,
            ttl: flags['asset-ttl'],
          });
          uploadedAssetUrls.push(asset.signedDownloadUrl);
        }
        this.info(`Successfully uploaded ${flags.install.length} file(s)`);
      }

      // Build params
      const delegatedPermissions = delegatedPermissionsFromFlags(this.parsedFlags ?? {});
      const params: AndroidInstanceCreateParams = {
        wait: true,
        reuseIfExists: flags['reuse-if-exists'] || undefined,
        spec: {
          envFromSecret: parseSecretEnv(flags['env-from-secret']),
          role: { permissions: delegatedPermissions ?? [] },
        },
      };

      const initialAssets = [
        ...(flags['install-asset'] || []).map((name) => ({
          kind: 'App' as const,
          source: 'AssetName' as const,
          assetName: name,
          launchMode: 'RelaunchIfRunning',
        })),
        ...[...(flags['install-url'] || []), ...uploadedAssetUrls].map((url) => ({
          kind: 'App' as const,
          source: 'URL' as const,
          url,
          launchMode: 'RelaunchIfRunning',
        })),
      ];
      if (initialAssets.length > 0) {
        params.spec!.initialAssets = initialAssets;
      }

      if (flags.region) params.spec!.region = flags.region;
      if (flags.jurisdiction) params.spec!.jurisdiction = flags.jurisdiction as 'us' | 'eu';
      Object.assign(
        params.spec!,
        androidDeviceSelection(flags['os-version'], flags.model as AndroidModel | undefined),
      );
      if (flags['hard-timeout']) params.spec!.hardTimeout = flags['hard-timeout'];
      if (flags['inactivity-timeout']) params.spec!.inactivityTimeout = flags['inactivity-timeout'];
      if (flags.tunnel) params.spec!.tunnel = flags.tunnel;
      const proxy = await requestedProxy(flags, () => savedProxyNames(this.client));
      if (proxy.note) this.info(proxy.note);
      if (proxy.proxy) params.spec!.proxy = proxy.proxy;
      if (tunnelHeaders) params.spec!.tunnelHeaders = tunnelHeaders;
      if (tunnelHeadersFromSecret) params.spec!.tunnelHeadersFromSecret = tunnelHeadersFromSecret;
      if (flags['blocked-domain']) params.spec!.blockedDomains = flags['blocked-domain'];

      const labels = parseLabels(flags.label);
      if (flags['display-name'] || labels) {
        params.metadata = {};
        if (flags['display-name']) params.metadata.displayName = flags['display-name'];
        if (labels) params.metadata.labels = labels;
      }

      const start = Date.now();
      const instance = await this.client.androidInstances.create(params);
      const mismatch = proxyMismatch('android', instance, proxy.proxy, proxy.country);
      if (mismatch) this.error(mismatch);
      const consoleUrl = this.consoleStreamUrl(instance.metadata.id);
      registerCreatedInstance(instance);

      if (wantsCaptures) {
        if (!instance.status.apiUrl) {
          this.error(`Instance ${instance.metadata.id} has no apiUrl yet, cannot start captures.`);
        }
        const { createInstanceClient } = await import('@limrun/api');
        const captureClient = await createInstanceClient({
          apiUrl: instance.status.apiUrl,
          token: instanceToken(instance),
          logLevel: this.shouldSuppressInfo() ? 'warn' : 'info',
        });
        try {
          const started = await startPersistedCaptures(captureClient, {
            record: flags.record,
            appLogsBundleId: flags['app-logs'],
            events: flags.events,
            ttlSeconds: captureTtlSeconds,
          });
          if (flags.perf) {
            await captureClient.startPerformanceCapture({ ttlSeconds: captureTtlSeconds });
            started.push('performance capture');
          }
          for (const capture of started) {
            this.info(`Started persisted ${capture} (kept for ${flags['persist-ttl']}).`);
          }
        } finally {
          captureClient.disconnect();
        }
      }

      this.info(`Created a new instance in ${((Date.now() - start) / 1000).toFixed(1)}s`);
      this.info(`Instance ID: ${instance.metadata.id}`);
      this.info(`Console URL: ${consoleUrl}`);

      if (flags.open && !this.shouldSuppressInfo()) {
        if (await openInBrowser(consoleUrl)) {
          this.info('Opened the console in your browser.');
        }
      }

      if (flags.rm) {
        const cleanup = async () => {
          try {
            await this.client.androidInstances.delete(instance.metadata.id);
            this.info(`${instance.metadata.id} is deleted`);
          } catch (e) {
            this.info(`Failed to delete instance: ${e}`);
          }
        };
        process.on('SIGINT', async () => {
          await cleanup();
          process.exit(0);
        });
        process.on('SIGTERM', async () => {
          await cleanup();
          process.exit(0);
        });
      }

      if (flags.connect) {
        if (flags.daemon && !flags.rm) {
          // android connect runs the tunnel in the background and waits until it is up, so a
          // failure surfaces here with its log, and the PID printed is the one holding the tunnel.
          const id = instance.metadata.id;
          let tunnel: { pid: number; logPath: string } | undefined;
          try {
            tunnel = await startDetached({
              name: `android-connect-${id}`,
              args: [
                'android',
                'connect',
                '--id',
                id,
                ...(flags['adb-path'] ? ['--adb-path', flags['adb-path']] : []),
                ...inheritedFlags(flags),
              ],
            });
          } catch (err) {
            // The instance exists either way; the tunnel can be retried on its own.
            if ((err as Error).message.includes('ENOENT')) {
              this.logToStderr(ADB_NOT_FOUND_NOTE);
            } else {
              this.warn(
                `The instance was created, but its ADB tunnel failed to start: ${(err as Error).message}\n` +
                  `Retry with: lim android connect --id ${id}`,
              );
            }
          }
          if (flags.json) {
            this.outputJson(createdInstanceOutput(instance, consoleUrl));
            return;
          }
          if (this.isQuietEnabled()) {
            this.output(id);
            return;
          }
          if (!tunnel) {
            this.output(`Created instance ${id}`);
            return;
          }
          this.output('');
          this.output(`ADB tunnel running in background (PID ${tunnel.pid}, log ${tunnel.logPath}).`);
          this.output('Find the device serial with: adb devices');
          this.output('');
          this.output(`Stop the tunnel by either killing the process or deleting the instance:`);
          this.output(`- kill ${tunnel.pid}`);
          this.output(`- lim android delete ${id}`);
          return;
        }

        if (flags.daemon && flags.rm) {
          this.info('--rm keeps the tunnel in the foreground so the instance can be deleted on exit.');
        }

        const { createInstanceClient } = await import('@limrun/api');
        const instanceClient = await createInstanceClient({
          ...(await resolveAndroidConnection(this.client, {
            id: instance.metadata.id,
            type: 'android',
            metadata: instance.metadata,
            apiUrl: instance.status.apiUrl,
            adbWebSocketUrl: instance.status.adbWebSocketUrl,
            token: instance.status.token,
          })),
          adbPath: flags['adb-path'],
          logLevel: this.shouldSuppressInfo() ? 'warn' : 'info',
        });

        let tunnel: Awaited<ReturnType<typeof instanceClient.startAdbTunnel>> | undefined;
        try {
          tunnel = await instanceClient.startAdbTunnel();
        } catch (err) {
          if (!(err as Error).message.includes('ENOENT')) throw err;
          this.logToStderr(ADB_NOT_FOUND_NOTE);
        }
        if (flags.json) this.outputJson(createdInstanceOutput(instance, consoleUrl));
        else if (this.isQuietEnabled()) this.output(instance.metadata.id);
        else if (tunnel)
          this.output(
            `ADB tunnel started on ${tunnel.address.address}:${tunnel.address.port}. Press Ctrl+C to stop.`,
          );
        else this.output(`Created instance ${instance.metadata.id}`);
        if (!tunnel) {
          if (!flags.rm) {
            instanceClient.disconnect();
            return;
          }
          // --rm still waits, so Ctrl+C deletes the instance.
          this.info('Press Ctrl+C to delete the instance.');
        }
        await new Promise<void>((resolve) => {
          const keepAlive = setInterval(() => {}, 1 << 30);
          const shutdown = () => {
            clearInterval(keepAlive);
            resolve();
          };
          process.on('SIGINT', shutdown);
          process.on('SIGTERM', shutdown);
        });

        tunnel?.close();
        instanceClient.disconnect();
      } else {
        if (flags.json) {
          this.outputJson(createdInstanceOutput(instance, consoleUrl));
        } else if (this.isQuietEnabled()) {
          this.output(instance.metadata.id);
        } else {
          this.output(`Created instance ${instance.metadata.id}`);
        }
      }
    });
  }
}
