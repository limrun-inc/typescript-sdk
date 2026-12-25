import { createdInstanceOutput } from '../../lib/create-output';
import { secretEnvFlags, secretFileFlags } from '../../lib/secret-env-flags';
import { parseSecretEnv, parseSecretFiles } from '../../lib/secret-env';
import { delegatedPermissionsFromFlags } from '../../lib/delegated-permissions';
import { fetchWhoAmI } from '../../lib/backend';
import { sandboxIosFolder } from '../../lib/sandbox-ios-folder';
import { Flags } from '@oclif/core';
import { BaseCommand } from '../../base-command';
import { formatXcode, resolveRequestedXcodeVersion, xcodeVersionFlags } from '../../lib/xcode-version';
import { parseLabels } from '../../lib/formatting';
import { registerCreatedInstance } from '../../lib/config';
import { formatSimulatorAttachResult, simulatorAttachJson } from '../../lib/simulator-attach';
import { wantsRestore } from '../../lib/cache';
import { snapshotFlags } from '../../lib/cache-flags';
import { type SimulatorAttachResult, type XcodeInstanceCreateParamsWithCache } from '@limrun/api';
import { type IosInstanceCreateParams } from '@limrun/api/resources/ios-instances';

export default class XcodeCreate extends BaseCommand {
  static summary = 'Create a new Xcode instance';
  static description =
    'Create a new cloud Xcode sandbox for remote sync and build workflows. Use `--ios` to also create a fresh iOS simulator and attach it, or `--attach` to attach an existing one. ' +
    'Without an `ios:` --permission, the sandbox gets an iOS folder of its own inside your default folder, so `xcrun simctl create` works inside it.';

  static examples = [
    '<%= config.bin %> xcode create',
    '<%= config.bin %> xcode create --ios',
    '<%= config.bin %> xcode create --attach --simulator-id <ios-instance-ID>',
    '<%= config.bin %> xcode create --rm --jurisdiction us',
    '<%= config.bin %> xcode create --label env=dev --display-name ci-builder',
    '<%= config.bin %> xcode create --tunnel corp-network',
    '<%= config.bin %> xcode create --snapshot-restore-keys "myapp-features,myapp-main"',
    '<%= config.bin %> xcode create --snapshot-key myapp-pr51 --snapshot-paths "Pods"',
    '<%= config.bin %> xcode create --xcode-version 27',
    '<%= config.bin %> xcode create --xcode-version 27.1',
  ];

  static flags = {
    ...BaseCommand.baseFlags,
    ...BaseCommand.permissionFlags,
    ...secretEnvFlags,
    ...secretFileFlags,
    rm: Flags.boolean({
      description: 'Delete the instance automatically when this CLI process exits',
      default: false,
    }),
    'display-name': Flags.string({
      description: 'Human-friendly display name shown in listings and the console',
    }),
    region: Flags.string({
      description:
        'Deprecated: a region is only a preference and may fall back to other regions when full. Use --jurisdiction to constrain where the sandbox runs.',
    }),
    jurisdiction: Flags.string({
      description:
        'Jurisdiction the sandbox must be created in. Unlike --region, this is a hard constraint: creation fails when no region in the jurisdiction has capacity.',
      options: ['us', 'eu'],
    }),
    'hard-timeout': Flags.string({ description: 'Hard timeout (e.g. 1m, 10m, 3h). Default: no timeout' }),
    'inactivity-timeout': Flags.string({
      description: 'Inactivity timeout (e.g. 1m, 10m, 3h). Default is in organization settings.',
    }),
    tunnel: Flags.string({
      description:
        'Name of a private tunnel, created in the console (Network) and run with lim tunnel run, that the ' +
        "sandbox must attach to before it becomes ready. Builds reach the tunnel's hosts through an HTTP proxy.",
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
    ios: Flags.boolean({
      description: 'Also create a fresh iOS simulator and attach it to the created Xcode instance',
      default: false,
    }),
    attach: Flags.boolean({
      description: 'Attach an existing iOS simulator to the created standalone Xcode instance',
      default: false,
    }),
    'simulator-id': Flags.string({
      description: 'Existing iOS simulator instance ID to attach when --attach is used',
    }),
    ...xcodeVersionFlags,
    ...snapshotFlags,
  };

  async run(): Promise<void> {
    const { flags } = await this.parse(XcodeCreate);
    // Validated before the sandbox is created, so a typo never leaves a billed sandbox behind.
    const requestedXcode = resolveRequestedXcodeVersion(flags['xcode-version']);
    if (flags.region) {
      this.warn(
        '--region is deprecated and only a preference; use --jurisdiction to constrain where it runs.',
      );
    }
    this.setParsedFlags(flags);
    if (flags.attach && flags.ios) {
      this.error('Use either --attach or --ios, not both.');
    }
    if (flags.attach && !flags['simulator-id']) {
      this.error('--attach requires --simulator-id.');
    }
    if (flags['simulator-id'] && !flags.attach) {
      this.error('--simulator-id requires --attach.');
    }

    const cache = this.cacheConfigFromFlags();
    if (cache && flags['reuse-if-exists']) {
      this.info('A reused instance keeps the snapshot configuration it was created with.');
    }
    let encryptionKey: string | undefined;
    try {
      encryptionKey = this.xcodeSnapshotEncryptionKey(cache, { creates: true });
    } catch (error) {
      this.error(error instanceof Error ? error.message : String(error));
    }
    if (encryptionKey && flags['reuse-if-exists']) {
      // A reused sandbox may already have built without the key.
      this.error('--snapshot-encryption-key cannot be combined with --reuse-if-exists.');
    }

    await this.withAuth(async () => {
      const labels = parseLabels(flags.label);
      const simulator = flags.attach ? await this.client.iosInstances.get(flags['simulator-id']!) : undefined;

      const delegatedPermissions = delegatedPermissionsFromFlags(this.parsedFlags ?? {}) ?? [];
      // Without an iOS permission of its own, the sandbox gets an iOS folder so `xcrun simctl create`
      // works inside it. The sandbox takes the folder's name too, so it lies next to its simulators.
      // A reuse matches on the name, so a sandbox meant for reuse keeps a name of the server's choosing.
      let iosName: string | undefined;
      if (!delegatedPermissions.some((p) => p.startsWith('ios:'))) {
        // The folder is a convenience, so a failed lookup only leaves it out.
        const ios = await fetchWhoAmI(this.client).then(sandboxIosFolder, () => undefined);
        if (ios) {
          delegatedPermissions.push(ios.permission);
          if (!flags['reuse-if-exists']) iosName = ios.name;
        } else {
          this.info(
            "The sandbox gets no iOS permission, so it cannot create simulators. Pass --permission 'ios:name/<folder>/*:all' with a folder you hold to give it one.",
          );
        }
      }
      const params: XcodeInstanceCreateParamsWithCache = {
        wait: true,
        reuseIfExists: flags['reuse-if-exists'] || undefined,
        spec: {
          ...(cache ? { cache } : {}),
          envFromSecret: parseSecretEnv(flags['env-from-secret']),
          fileFromSecret: parseSecretFiles(flags['file-from-secret']),
          role: { permissions: delegatedPermissions },
        },
      };

      if (flags.region) params.spec!.region = flags.region;
      if (flags.jurisdiction) params.spec!.jurisdiction = flags.jurisdiction as 'us' | 'eu';
      if (flags['hard-timeout']) params.spec!.hardTimeout = flags['hard-timeout'];
      if (flags['inactivity-timeout']) params.spec!.inactivityTimeout = flags['inactivity-timeout'];
      const tunnel = this.autoCreateTunnel();
      if (tunnel) params.spec!.tunnel = tunnel;

      if (flags['display-name'] || labels || iosName) {
        params.metadata = {};
        if (flags['display-name']) params.metadata.displayName = flags['display-name'];
        if (labels) params.metadata.labels = labels;
        if (iosName) params.metadata.name = iosName;
      }

      const start = Date.now();
      const instance = await this.client.xcodeInstances.create(params);
      const consoleUrl = this.consoleStreamUrl(instance.metadata.id);
      registerCreatedInstance(instance);
      if (encryptionKey) {
        // Before an Xcode selection or an attach, which would count as work and end the restore.
        this._instancesCreatedThisRun.add(instance.metadata.id);
        await this.sendXcodeSnapshotKey(instance, encryptionKey);
      }
      let attachResult: SimulatorAttachResult | undefined;
      let attachedSimulator = simulator;
      let createdSimulator = false;
      const cleanup = async () => {
        try {
          await this.client.xcodeInstances.delete(instance.metadata.id);
          this.info(`${instance.metadata.id} is deleted`);
        } catch (e) {
          this.info(`Failed to delete instance: ${e}`);
        }
        if (createdSimulator && attachedSimulator) {
          try {
            await this.client.iosInstances.delete(attachedSimulator.metadata.id);
            this.info(`${attachedSimulator.metadata.id} is deleted`);
          } catch (e) {
            this.info(`Failed to delete instance: ${e}`);
          }
        }
      };
      if (requestedXcode) {
        try {
          const xcodeClient = await this.client.xcodeInstances.createClient({
            instance,
            logLevel: this.shouldSuppressInfo() ? 'warn' : 'info',
          });
          const result = await this.selectXcode(xcodeClient, requestedXcode.version);
          if (!result.alreadyBound) {
            this.info(`Sandbox uses Xcode ${formatXcode(result.bound)}`);
          }
        } catch (err) {
          this.info(
            `Created Xcode instance ${instance.metadata.id}, but selecting Xcode ${requestedXcode.version} failed.`,
          );
          if (flags.rm) {
            await cleanup();
          }
          throw err;
        }
      }
      if (flags.ios) {
        try {
          const xcodeClient = await this.client.xcodeInstances.createClient({
            instance,
            logLevel: this.shouldSuppressInfo() ? 'warn' : 'info',
          });
          const simParams: IosInstanceCreateParams = {
            wait: true,
            reuseIfExists: flags['reuse-if-exists'] || undefined,
            spec: { role: { permissions: [] } },
          };
          if (flags.region) simParams.spec!.region = flags.region;
          if (flags.jurisdiction) simParams.spec!.jurisdiction = flags.jurisdiction as 'us' | 'eu';
          if (flags['hard-timeout']) simParams.spec!.hardTimeout = flags['hard-timeout'];
          if (flags['inactivity-timeout']) simParams.spec!.inactivityTimeout = flags['inactivity-timeout'];
          if (flags['display-name'] || labels) {
            simParams.metadata = {};
            if (flags['display-name']) simParams.metadata.displayName = flags['display-name'];
            if (labels) simParams.metadata.labels = labels;
          }
          attachedSimulator = await this.client.iosInstances.create(simParams);
          createdSimulator = true;
          try {
            attachResult = await xcodeClient.attachSimulator(attachedSimulator);
          } catch (err) {
            // The simulator is useless without the attach; never leak a billed
            // one. Reuse only matches this command's own labels, so a reused
            // instance is part of the same workflow and fine to delete too.
            await this.client.iosInstances.delete(attachedSimulator.metadata.id).catch(() => {});
            attachedSimulator = undefined;
            createdSimulator = false;
            throw err;
          }
        } catch (err) {
          this.info(
            `Created Xcode instance ${instance.metadata.id}, but creating or attaching a simulator failed.`,
          );
          if (flags.rm) {
            await cleanup();
          }
          throw err;
        }
      } else if (flags.attach && simulator) {
        try {
          const xcodeClient = await this.client.xcodeInstances.createClient({
            instance,
            logLevel: this.shouldSuppressInfo() ? 'warn' : 'info',
          });
          attachResult = await xcodeClient.attachSimulator(simulator);
        } catch (err) {
          this.info(`Created Xcode instance ${instance.metadata.id}, but attach failed.`);
          if (flags.rm) {
            await cleanup();
          }
          throw err;
        }
      }
      this.info(`Created a new Xcode instance in ${((Date.now() - start) / 1000).toFixed(1)}s`);
      this.info('Xcode Instance:');
      this.info(`  ID: ${instance.metadata.id}`);
      this.info(`  Console URL: ${consoleUrl}`);
      this.info(`  Region: ${instance.spec.region}`);
      this.info(`  State: ${instance.status.state}`);
      if (attachedSimulator) {
        registerCreatedInstance(attachedSimulator);
        if (createdSimulator) {
          this.info('iOS Simulator:');
          this.info(`  ID: ${attachedSimulator.metadata.id}`);
          this.info(`  Console URL: ${this.consoleStreamUrl(attachedSimulator.metadata.id)}`);
        }
        if (attachResult) {
          this.info(
            formatSimulatorAttachResult(attachedSimulator.metadata.id, instance.metadata.id, attachResult),
          );
        }
      }

      if (wantsRestore(cache) && !encryptionKey) {
        await this.awaitCacheRestore(instance.metadata.id);
      }

      if (flags.json) {
        if (attachResult && attachedSimulator) {
          this.outputJson({
            ...createdInstanceOutput(instance, consoleUrl),
            ...(createdSimulator ?
              {
                simulator: createdInstanceOutput(
                  attachedSimulator,
                  this.consoleStreamUrl(attachedSimulator.metadata.id),
                ),
              }
            : {}),
            attach: simulatorAttachJson(attachedSimulator.metadata.id, instance.metadata.id, attachResult),
          });
        } else {
          this.outputJson(createdInstanceOutput(instance, consoleUrl));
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
