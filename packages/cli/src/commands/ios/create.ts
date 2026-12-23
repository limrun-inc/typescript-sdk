import { createdInstanceOutput } from '../../lib/create-output';
import { secretEnvFlags } from '../../lib/secret-env-flags';
import { parseSecretEnv } from '../../lib/secret-env';
import { delegatedPermissionsFromFlags } from '../../lib/delegated-permissions';
import path from 'path';
import { xcodeSnapshotFlags, xcodeSnapshotMessage, xcodeSnapshotOptions } from '../../lib/cache-flags';
import {
  checkSnapshotEncryptionKey,
  iosSnapshotPermissions,
  parseSnapshotConfig,
  wantsRestore,
} from '../../lib/cache';
import { Args, Flags } from '@oclif/core';
import { openInBrowser } from '../../lib/browser';
import { BaseCommand } from '../../base-command';
import { parseLabels } from '../../lib/formatting';
import { registerCreatedInstance } from '../../lib/config';
import { formatSimulatorAttachResult, simulatorAttachJson } from '../../lib/simulator-attach';
import { formatDurationMs } from '../../lib/duration';
import { parseDurationSeconds } from '../../lib/duration';
import { proxyMismatch, requestedProxy, savedProxyNames } from '../../lib/proxy';
import { assertDistinctHeaderNames, parseHeaderSecrets, parseTunnelHeaders } from '../../lib/tunnel-headers';
import { startPersistedCaptures } from '../../lib/session-captures';
import { Ios, type IosSnapshotRequestStatus, type SimulatorAttachResult } from '@limrun/api';
import { type IosInstanceCreateParams } from '@limrun/api/resources/ios-instances';
import { instanceToken } from '@limrun/api/instance-token';
import { IOS_MODELS, IOS_OS_VERSIONS, iosDeviceSelection } from '../../lib/ios-device-selection';

export default class IosCreate extends BaseCommand {
  static summary = 'Create a new iOS instance';
  static description =
    'Create a new cloud iOS simulator instance and wait for it to become ready. You can attach labels, install apps, choose a device model, and optionally create and attach an Xcode sandbox.';

  static examples = [
    '<%= config.bin %> ios create',
    '<%= config.bin %> ios create --rm --model ipad',
    '<%= config.bin %> ios create --os-version 27',
    '<%= config.bin %> ios create --jurisdiction us --install-asset my-app.ipa',
    '<%= config.bin %> ios create --keychain keychain/login.tar.gz',
    '<%= config.bin %> ios create --keychain-url https://example.t3.storage.dev/...',
    '<%= config.bin %> ios create --install ./MyApp.ipa',
    '<%= config.bin %> ios create --install-url https://example.t3.storage.dev/MyApp.ipa?...',
    '<%= config.bin %> ios create --attach <xcode-instance-ID>',
    '<%= config.bin %> ios create --force-bundle-id com.example.myapp',
    '<%= config.bin %> ios create --tunnel staging',
    '<%= config.bin %> ios create --proxy managed',
    '<%= config.bin %> ios create --proxy managed --proxy-country DE',
    '<%= config.bin %> ios create --proxy my-provider',
    "<%= config.bin %> ios create --tunnel staging --tunnel-header 'X-Run-Id: run-4812'",
    "<%= config.bin %> ios create --tunnel staging --tunnel-header-from-secret 'Authorization=name/proxy-key'",
    '<%= config.bin %> ios create --snapshot-key myapp-main',
    '<%= config.bin %> ios create --snapshot-key myapp-main --snapshot-encryption-key "$(cat snapshot.key)"',
    "<%= config.bin %> ios create --blocked-domain facebook.com --blocked-domain '*.facebook.com'",
    '<%= config.bin %> ios create --record --events --app-logs com.example.myapp --persist-ttl 24h',
    '<%= config.bin %> ios create --perf --persist-ttl 24h',
  ];

  static args = {
    xcodeId: Args.string({
      description: 'Xcode target to attach to. Defaults to the most recently created Xcode target.',
      required: false,
    }),
  };

  static flags = {
    ...xcodeSnapshotFlags,
    ...BaseCommand.baseFlags,
    ...BaseCommand.permissionFlags,
    ...secretEnvFlags,
    rm: Flags.boolean({
      description: 'Delete the instance automatically when this CLI process exits',
      default: false,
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
    'hard-timeout': Flags.string({ description: 'Hard timeout (e.g. 1m, 10m, 3h). Default: no timeout' }),
    'inactivity-timeout': Flags.string({
      description: 'Inactivity timeout (e.g. 1m, 10m, 3h). Default is in organization settings.',
    }),
    'snapshot-key': Flags.string({
      description:
        'Simulator snapshot key to restore before the instance becomes ready and to save back to when it terminates. ' +
        'A snapshot keeps installed apps, their data, the keychain and privacy permissions. Keys are shared by your ' +
        'organization and the last save wins. Manage them with lim ios snapshot.',
    }),
    // No env binding: macOS, Windows and Gradle users already set LIM_SNAPSHOT_ENCRYPTION_KEY, and
    // reading it here would switch their existing iOS snapshots to encrypted ones without a word.
    'snapshot-encryption-key': Flags.string({
      description:
        'Base64 AES-256 key, 32 random bytes, that encrypts the simulator snapshot --snapshot-key saves and ' +
        'decrypts the one it restores. Generate one with: openssl rand -base64 32. Limrun stores no copy, so a ' +
        'lost key makes the snapshot unreadable. The key goes only to the instance, which keeps it in memory. ' +
        'Used only with --snapshot-key.',
    }),
    'force-bundle-id': Flags.string({
      description: 'Lock the simulator to this app after it first enters the foreground',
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
        'Limrun runs, or the name of a proxy of your own, created with lim proxy create. ' +
        "The simulator's system HTTP and HTTPS proxy points at it, so Safari and apps that follow the " +
        "system proxy send the proxy's domains through it. Managed, and a proxy saved with " +
        '--all-traffic, carry all their requests. ' +
        'If the proxy fails, those requests fail: they never leave directly. Traffic that ignores the ' +
        'system proxy, such as raw sockets and UDP, leaves as usual, and lim ios proxy set and clear ' +
        'are refused. Limrun enables managed per organization. A saved proxy that is itself named ' +
        'managed keeps that name. An instance takes a private tunnel or a proxy, not both. ' +
        '--reuse-if-exists returns only an instance on the same proxy with the same domains.',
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
    'blocked-domain': Flags.string({
      description:
        'Domain the simulator cannot resolve, set before the instance becomes ready: an exact name, or a quoted ' +
        '"*." wildcard that covers subdomains but not the name itself. Repeat to block more.',
      multiple: true,
    }),
    label: Flags.string({
      description: 'Metadata label in key=value format. Repeat to attach multiple labels.',
      multiple: true,
    }),
    model: Flags.string({
      description: 'Device model to create',
      options: IOS_MODELS,
    }),
    'os-version': Flags.string({
      description:
        'iOS major version to create (17, 18, 26 or 27). iPhone runs all four, as an iPhone 15 Pro on 17; iPad runs 26 and 27; iPhone SE, iPhone 17e and iPhone Duo 27; Watch 26.',
      options: IOS_OS_VERSIONS,
    }),
    'reuse-if-exists': Flags.boolean({
      description:
        'Return a running instance whose labels exactly match --label instead of creating one; ' +
        'needs at least one --label, and the instance keeps its permissions',
      default: false,
    }),
    'install-asset': Flags.string({
      description: 'Existing asset name to install onto the instance after creation',
      multiple: true,
    }),
    'install-url': Flags.string({
      description:
        'Signed download URL of an app to install onto the instance after creation. Repeat for multiple URLs.',
      multiple: true,
    }),
    keychain: Flags.string({
      description: 'Existing Keychain asset name to restore after creation.',
      multiple: true,
    }),
    'keychain-url': Flags.string({
      description: 'Presigned Keychain asset URL to restore after creation.',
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
    xcode: Flags.boolean({
      description: 'Also create an Xcode sandbox and attach the simulator to it for build and sync workflows',
      default: false,
    }),
    attach: Flags.boolean({
      description: 'Attach the created simulator to an existing Xcode target',
      default: false,
    }),
    open: Flags.boolean({
      description: 'Open the Console URL in your browser once the instance is ready. Use --no-open to skip.',
      default: true,
      allowNo: true,
    }),
    record: Flags.boolean({
      description:
        'Start a persisted session recording as soon as the instance is ready. It keeps recording until stopped or the instance terminates; list results with `lim ios recordings`.',
      default: false,
    }),
    'app-logs': Flags.string({
      description:
        'Start a persisted app log capture for this bundle ID as soon as the instance is ready, and launch the app. List results with `lim ios app-logs`.',
    }),
    events: Flags.boolean({
      description:
        'Start a persisted event log capture (taps, scrolls, commands) as soon as the instance is ready. List results with `lim ios events`.',
      default: false,
    }),
    perf: Flags.boolean({
      description:
        'Save the CPU and memory of the apps you install, sampled once a second, from the moment the instance is ready. List results with `lim ios perf-captures`; read live figures any time with `lim ios perf`.',
      default: false,
    }),
    'persist-ttl': Flags.string({
      description:
        'How long captures started by --record, --app-logs, --events, and --perf are kept, as a duration like 72h or 90m.',
      default: '72h',
    }),
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(IosCreate);
    if (flags.region) {
      this.warn(
        '--region is deprecated and only a preference; use --jurisdiction to constrain where it runs.',
      );
    }
    this.setParsedFlags(flags);
    const xcodeSnapshot = xcodeSnapshotOptions(flags);
    let cache: ReturnType<typeof parseSnapshotConfig>;
    let xcodeEncryptionKey: string | undefined;
    try {
      if (!flags.xcode && (parseSnapshotConfig(xcodeSnapshot) || xcodeSnapshot['no-snapshot'])) {
        this.error('--xcode-snapshot-* options configure the Xcode sandbox and require --xcode.');
      }
      cache =
        flags.xcode ? this.cacheConfigFromFlags('xcode', xcodeSnapshot, '--xcode-snapshot-key') : undefined;
      if (!flags.xcode && flags['xcode-snapshot-encryption-key']) {
        this.error('--xcode-snapshot-encryption-key configures the Xcode sandbox and requires --xcode.');
      }
      xcodeEncryptionKey = this.xcodeSnapshotEncryptionKey(cache, {
        creates: true,
        flag: 'xcode-snapshot-encryption-key',
      });
      if (xcodeEncryptionKey && flags['reuse-if-exists']) {
        this.error('--xcode-snapshot-encryption-key cannot be combined with --reuse-if-exists.');
      }
    } catch (error) {
      if (!(error instanceof Error) || 'oclif' in error) throw error;
      this.error(xcodeSnapshotMessage(error.message));
    }
    if (flags.attach && flags.xcode) {
      this.error('Use either --attach or --xcode, not both.');
    }
    if (args.xcodeId && !flags.attach) {
      this.error('Xcode target argument requires --attach.');
    }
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
    // An encrypted snapshot is restored through the instance's own snapshot request, so its key
    // stays off the spec.
    // An empty value, such as "$(cat snapshot.key)" with no file, is refused rather than read as
    // no key, which would save the snapshot unencrypted.
    let snapshotRequest: { key: string; encryptionKey: string } | undefined;
    if (flags['snapshot-encryption-key'] !== undefined) {
      if (!flags['snapshot-key']) {
        this.error(
          '--snapshot-encryption-key needs --snapshot-key: it encrypts the snapshot that key names.',
        );
      }
      try {
        checkSnapshotEncryptionKey(flags['snapshot-encryption-key']);
      } catch (error) {
        this.error(error instanceof Error ? error.message : String(error));
      }
      snapshotRequest = { key: flags['snapshot-key'], encryptionKey: flags['snapshot-encryption-key'] };
      // Reuse matches labels, not snapshots, so it can return a simulator already in use that
      // never restored this one; the restore would then replace its state.
      if (flags['reuse-if-exists']) {
        this.error('--snapshot-encryption-key cannot be combined with --reuse-if-exists.');
      }
      // Initial apps and keychains land before the simulator is ready, and the restore runs after,
      // so it would replace them or refuse to run over them.
      const initial = (
        ['install', 'install-asset', 'install-url', 'keychain', 'keychain-url'] as const
      ).filter((name) => flags[name]?.length);
      if (initial.length) {
        this.error(
          `--snapshot-encryption-key cannot be combined with ${initial
            .map((name) => `--${name}`)
            .join(', ')}: ` +
            'the encrypted snapshot restores after the simulator is ready. Install apps after the restore with ' +
            'lim ios install.',
        );
      }
    }
    const hasKeychainInitialAssets = Boolean(flags.keychain?.length || flags['keychain-url']?.length);
    await this.withAuth(async () => {
      const attachTarget = flags.attach ? await this.resolveXcodeTarget(args.xcodeId) : undefined;
      const attachClient = attachTarget ? await this.resolveXcodeClient(attachTarget) : undefined;

      // Uploaded files are installed via their signed download URL so the
      // instance can fetch them directly without a server-side name lookup.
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

      const delegatedPermissions = delegatedPermissionsFromFlags(this.parsedFlags ?? {});
      const params: IosInstanceCreateParams = {
        wait: true,
        reuseIfExists: flags['reuse-if-exists'] || undefined,
        spec: {
          envFromSecret: parseSecretEnv(flags['env-from-secret']),
          role: {
            permissions: [
              ...(delegatedPermissions ?? []),
              ...(snapshotRequest ? iosSnapshotPermissions(snapshotRequest.key) : []),
            ],
          },
        },
      };

      const appAssets = [
        ...(flags['install-asset'] || []).map((name) => ({
          kind: 'App' as const,
          source: 'AssetName' as const,
          assetName: name,
        })),
        ...[...(flags['install-url'] || []), ...uploadedAssetUrls].map((url) => ({
          kind: 'App' as const,
          source: 'URL' as const,
          url,
        })),
      ];
      if (appAssets.length > 0) {
        params.spec!.initialAssets = appAssets;
      }
      if (hasKeychainInitialAssets) {
        if (!params.spec) params.spec = {};
        params.spec!.initialAssets = [
          ...(params.spec!.initialAssets || []),
          ...(flags.keychain || []).map((name) => ({
            kind: 'Keychain' as const,
            source: 'AssetName' as const,
            assetName: name,
          })),
          ...(flags['keychain-url'] || []).map((url) => ({
            kind: 'Keychain' as const,
            source: 'URL' as const,
            url,
          })),
        ];
      }

      if (flags.region) params.spec!.region = flags.region;
      if (flags.jurisdiction) params.spec!.jurisdiction = flags.jurisdiction as 'us' | 'eu';
      Object.assign(params.spec!, iosDeviceSelection(flags['os-version'], flags.model));
      if (flags['hard-timeout']) params.spec!.hardTimeout = flags['hard-timeout'];
      if (flags['inactivity-timeout']) params.spec!.inactivityTimeout = flags['inactivity-timeout'];
      if (flags['force-bundle-id']) params.spec!.forceBundleId = flags['force-bundle-id'];
      if (flags.tunnel) params.spec!.tunnel = flags.tunnel;
      const proxy = await requestedProxy(flags, () => savedProxyNames(this.client));
      if (proxy.note) this.info(proxy.note);
      if (proxy.proxy) params.spec!.proxy = proxy.proxy;
      if (tunnelHeaders) params.spec!.tunnelHeaders = tunnelHeaders;
      if (tunnelHeadersFromSecret) params.spec!.tunnelHeadersFromSecret = tunnelHeadersFromSecret;
      if (flags['blocked-domain']) params.spec!.blockedDomains = flags['blocked-domain'];
      if (flags['snapshot-key'] && !snapshotRequest) params.spec!.snapshot = { key: flags['snapshot-key'] };

      const labels = parseLabels(flags.label);
      if (flags['display-name'] || labels) {
        params.metadata = {};
        if (flags['display-name']) params.metadata.displayName = flags['display-name'];
        if (labels) params.metadata.labels = labels;
      }

      const createStart = Date.now();
      const instance = await this.client.iosInstances.create(params);
      const createDurationMs = Date.now() - createStart;
      const mismatch = proxyMismatch('ios', instance, proxy.proxy, proxy.country);
      if (mismatch) this.error(mismatch);
      const consoleUrl = this.consoleStreamUrl(instance.metadata.id);
      registerCreatedInstance(instance);

      let requested: IosSnapshotRequestStatus | undefined;
      if (snapshotRequest) {
        this.info(`Restoring simulator snapshot ${snapshotRequest.key}...`);
        let snapshotClient: Awaited<ReturnType<typeof Ios.createInstanceClient>> | undefined;
        try {
          if (!instance.status.apiUrl) {
            throw new Error('the instance has no apiUrl yet');
          }
          snapshotClient = await Ios.createInstanceClient({
            apiUrl: instance.status.apiUrl,
            token: instanceToken(instance),
            logLevel: this.shouldSuppressInfo() ? 'warn' : 'info',
          });
          requested = await snapshotClient.restoreSnapshot(snapshotRequest);
        } catch (err) {
          // The instance does not save without a restore that ended, so the saved snapshot is safe.
          const failure = `Simulator snapshot restore failed: ${
            err instanceof Error ? err.message : String(err)
          }`;
          if (flags.rm) {
            await this.client.iosInstances.delete(instance.metadata.id).then(
              () => this.info(`${instance.metadata.id} is deleted`),
              (e) => this.info(`Failed to delete instance: ${e}`),
            );
            this.error(failure);
          }
          // It runs and bills, so name it and leave the choice to the caller.
          this.error(
            `${failure}\n` +
              `iOS instance ${instance.metadata.id} is running: ${consoleUrl}\n` +
              `Delete it with: lim ios delete ${instance.metadata.id}`,
          );
        } finally {
          snapshotClient?.disconnect();
        }
      }

      if (wantsCaptures) {
        if (!instance.status.apiUrl) {
          this.error(`Instance ${instance.metadata.id} has no apiUrl yet, cannot start captures.`);
        }
        const captureClient = await Ios.createInstanceClient({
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
          if (flags['app-logs']) {
            // Any launch of an installed app feeds the capture. Launching it
            // here starts the capture with the app's first lines.
            try {
              await captureClient.launchApp(flags['app-logs'], { mode: 'RelaunchIfRunning' });
              this.info(`Launched ${flags['app-logs']} to feed the app log capture.`);
            } catch (e) {
              this.warn(
                `Could not launch ${flags['app-logs']}: ${e instanceof Error ? e.message : e}. ` +
                  'The app log capture records the app once it runs.',
              );
            }
          }
        } finally {
          captureClient.disconnect();
        }
      }
      let createdXcode: Awaited<ReturnType<typeof this.client.xcodeInstances.create>> | undefined;
      const cleanup = async () => {
        try {
          await this.client.iosInstances.delete(instance.metadata.id);
          this.info(`${instance.metadata.id} is deleted`);
        } catch (e) {
          this.info(`Failed to delete instance: ${e}`);
        }
        if (createdXcode) {
          try {
            await this.client.xcodeInstances.delete(createdXcode.metadata.id);
            this.info(`${createdXcode.metadata.id} is deleted`);
          } catch (e) {
            this.info(`Failed to delete instance: ${e}`);
          }
        }
      };
      let attachResult: SimulatorAttachResult | undefined;
      let attachDurationMs: number | undefined;
      let attachedXcodeId: string | undefined;
      if (attachClient && attachTarget) {
        try {
          const attachStart = Date.now();
          attachResult = await attachClient.attachSimulator(instance);
          attachDurationMs = Date.now() - attachStart;
          attachedXcodeId = attachTarget.id;
        } catch (err) {
          this.info(`Created iOS instance ${instance.metadata.id}, but attach failed.`);
          if (flags.rm) {
            await cleanup();
          }
          throw err;
        }
      } else if (flags.xcode) {
        try {
          createdXcode = await this.client.xcodeInstances.create({
            wait: true,
            reuseIfExists: flags['reuse-if-exists'] || undefined,
            ...(params.metadata ? { metadata: params.metadata } : {}),
            spec: {
              envFromSecret: parseSecretEnv(flags['env-from-secret']),
              role: { permissions: delegatedPermissions ?? [] },
              ...(cache ? { cache } : {}),
              ...(flags.region ? { region: flags.region } : {}),
              ...(flags.jurisdiction ? { jurisdiction: flags.jurisdiction as 'us' | 'eu' } : {}),
              ...(flags['hard-timeout'] ? { hardTimeout: flags['hard-timeout'] } : {}),
              ...(flags['inactivity-timeout'] ? { inactivityTimeout: flags['inactivity-timeout'] } : {}),
            },
          });
          registerCreatedInstance(createdXcode);
          if (xcodeEncryptionKey) {
            await this.sendXcodeSnapshotKey(
              createdXcode,
              xcodeEncryptionKey,
              '--xcode-snapshot-encryption-key',
            );
          } else if (wantsRestore(cache)) {
            await this.awaitCacheRestore(createdXcode.metadata.id);
          }
          const xcodeClient = await this.client.xcodeInstances.createClient({
            instance: createdXcode,
            logLevel: this.shouldSuppressInfo() ? 'warn' : 'info',
          });
          const attachStart = Date.now();
          attachResult = await xcodeClient.attachSimulator(instance);
          attachDurationMs = Date.now() - attachStart;
          attachedXcodeId = createdXcode.metadata.id;
        } catch (err) {
          this.info(
            `Created iOS instance ${instance.metadata.id}, but creating or attaching an Xcode sandbox failed.`,
          );
          // The sandbox is useless without the attach; never leak a billed
          // one. Reuse only matches this command's own labels, so a reused
          // instance is part of the same workflow and fine to delete too.
          if (createdXcode) {
            await this.client.xcodeInstances.delete(createdXcode.metadata.id).catch(() => {});
            createdXcode = undefined;
          }
          if (flags.rm) {
            await cleanup();
          }
          throw err;
        }
      }
      const createdMessage =
        flags.xcode ?
          `Created a new iOS instance with an attached Xcode sandbox in ${formatDurationMs(
            createDurationMs,
          )}.`
        : `Created a new iOS instance in ${formatDurationMs(createDurationMs)}.`;
      this.info(createdMessage);
      this.info('iOS Instance:');
      this.info(`  ID: ${instance.metadata.id}`);
      this.info(`  Console URL: ${consoleUrl}`);
      this.info(`  Region: ${instance.spec.region}`);
      this.info(`  State: ${instance.status.state}`);
      const snapshot = instance.status.snapshot;
      if (snapshotRequest && requested) {
        const restore = requested.restore;
        const phase = restore.phase === 'skipped' ? 'empty' : restore.phase;
        const detail = restore.message ? `: ${restore.message}` : '';
        this.info(`  Simulator snapshot ${snapshotRequest.key} (encrypted): ${phase}${detail}`);
        if (restore.phase === 'failed') {
          this.warn(
            'Saving is disabled for this instance, so the previous snapshot stays when it terminates.' +
              (restore.reason === 'key_mismatch' || restore.reason === 'key_missing' ?
                ' Check --snapshot-encryption-key: it does not open the saved snapshot.'
              : ''),
          );
        } else {
          this.info('  The snapshot is saved, encrypted, when the instance terminates.');
        }
      } else if (flags['snapshot-key'] && snapshot) {
        const restore = snapshot.restore;
        const detail = restore.message ? `: ${restore.message}` : '';
        this.info(`  Simulator snapshot ${flags['snapshot-key']}: ${restore.phase}${detail}`);
        if (snapshot.save.phase === 'disabled') {
          this.warn(
            'Saving is disabled for this instance, so the previous snapshot stays when it terminates.',
          );
        } else {
          this.info('  The snapshot is saved when the instance terminates.');
        }
      }
      if (createdXcode) {
        this.info('Xcode Instance:');
        this.info(`  ID: ${createdXcode.metadata.id}`);
        if (createdXcode.status.apiUrl) {
          this.info(`  URL: ${createdXcode.status.apiUrl}`);
        }
      }
      if (attachResult && attachedXcodeId) {
        if (attachDurationMs !== undefined) {
          this.info(`Attach/install completed in ${formatDurationMs(attachDurationMs)}.`);
        }
        this.info(formatSimulatorAttachResult(instance.metadata.id, attachedXcodeId, attachResult));
      }

      if (flags.open && !this.shouldSuppressInfo()) {
        if (await openInBrowser(consoleUrl)) {
          this.info('Opened the console in your browser.');
        }
      }

      if (flags.json) {
        if (attachResult && attachedXcodeId) {
          this.outputJson({
            ...createdInstanceOutput(instance, consoleUrl),
            ...(createdXcode ?
              { xcode: createdInstanceOutput(createdXcode, this.consoleStreamUrl(createdXcode.metadata.id)) }
            : {}),
            attach: simulatorAttachJson(instance.metadata.id, attachedXcodeId, attachResult),
            ...(requested ? { snapshotRequest: requested } : {}),
          });
        } else {
          this.outputJson({
            ...createdInstanceOutput(instance, consoleUrl),
            ...(requested ? { snapshotRequest: requested } : {}),
          });
        }
      } else if (this.isQuietEnabled()) {
        this.output(instance.metadata.id);
      }

      if (flags.rm) {
        this.info('Instance running. Press Ctrl+C to stop and delete.');
        await new Promise<void>((resolve) => {
          const keepAlive = setInterval(() => {}, 1 << 30);
          const shutdown = () => {
            clearInterval(keepAlive);
            resolve();
          };
          process.on('SIGINT', shutdown);
          process.on('SIGTERM', shutdown);
        });
        await cleanup();
      }
    });
  }
}
