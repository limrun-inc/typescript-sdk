import { createdInstanceOutput } from '../../lib/create-output';
import { secretEnvFlags, secretFileFlags } from '../../lib/secret-env-flags';
import { parseSecretEnv, parseSecretFiles } from '../../lib/secret-env';
import { delegatedPermissionsFromFlags } from '../../lib/delegated-permissions';
import { Flags } from '@oclif/core';
import { BaseCommand } from '../../base-command';
import { parseLabels } from '../../lib/formatting';
import { registerCreatedInstance, type LastGradleInstance } from '../../lib/config';
import { type GradleInstanceCreateParams } from '@limrun/api/resources/gradle-instances';
import { gradleSnapshotConfig, gradleSnapshotPermissions, wantsRestore } from '../../lib/cache';
import { gradleSnapshotFlags } from '../../lib/cache-flags';

export default class GradleCreate extends BaseCommand {
  static summary = 'Create a new gradle instance';
  static description = 'Create a new cloud gradle build sandbox for remote Android builds.';

  static examples = [
    '<%= config.bin %> gradle create',
    '<%= config.bin %> gradle create --jurisdiction eu',
    '<%= config.bin %> gradle create --label env=dev --display-name ci-builder',
    '<%= config.bin %> gradle create --tunnel corp-network',
    '<%= config.bin %> gradle create --snapshot-key myapp-pr51 --snapshot-restore-keys "myapp-pr51,myapp-main"',
    '<%= config.bin %> gradle create --snapshot-key myapp-main --snapshot-encryption-key "$(cat snapshot.key)"',
  ];

  static flags = {
    ...BaseCommand.baseFlags,
    ...BaseCommand.permissionFlags,
    ...secretEnvFlags,
    ...secretFileFlags,
    ...gradleSnapshotFlags,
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
      description: 'Inactivity timeout (e.g. 1m, 10m, 3h). Default is 5m.',
    }),
    tunnel: Flags.string({
      description:
        'Name of a private tunnel, created in the console (Network) and run with lim tunnel run, that the ' +
        "instance must attach to before it becomes ready. Builds reach the tunnel's hosts through an HTTP proxy.",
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
  };

  async run(): Promise<void> {
    const { flags } = await this.parse(GradleCreate);
    if (flags.region) {
      this.warn(
        '--region is deprecated and only a preference; use --jurisdiction to constrain where it runs.',
      );
    }
    this.setParsedFlags(flags);
    const config = this.cacheConfigFromFlags('gradle');
    const request = this.gradleSnapshotRequestFromFlags(config);
    const snapshot = request ? undefined : gradleSnapshotConfig(config);
    if (snapshot && flags['reuse-if-exists']) {
      this.info('A reused instance keeps the snapshot configuration it was created with.');
    }

    await this.withAuth(async () => {
      const labels = parseLabels(flags.label, (line) => this.warn(line));
      const metadata = {
        ...(flags['display-name'] && { displayName: flags['display-name'] }),
        ...(labels && { labels }),
      };
      const delegatedPermissions = delegatedPermissionsFromFlags(this.parsedFlags ?? {});
      const tunnel = this.autoCreateTunnel();
      const params: GradleInstanceCreateParams = {
        wait: true,
        reuseIfExists: flags['reuse-if-exists'] || undefined,
        spec: {
          envFromSecret: parseSecretEnv(flags['env-from-secret']),
          fileFromSecret: parseSecretFiles(flags['file-from-secret']),
          role: {
            permissions: [
              ...(delegatedPermissions ?? []),
              ...(request ? gradleSnapshotPermissions(request) : []),
            ],
          },
          ...(flags.region && { region: flags.region }),
          ...(flags.jurisdiction && { jurisdiction: flags.jurisdiction as 'us' | 'eu' }),
          ...(flags['hard-timeout'] && { hardTimeout: flags['hard-timeout'] }),
          ...(flags['inactivity-timeout'] && { inactivityTimeout: flags['inactivity-timeout'] }),
          ...(tunnel && { tunnel }),
          ...(snapshot ? { snapshot } : {}),
        },
        ...(Object.keys(metadata).length > 0 && { metadata }),
      };
      const instance = await this.client.gradleInstances.create(params);
      const consoleUrl = this.consoleBuildUrl(instance.metadata.id);
      const target = registerCreatedInstance(instance) as LastGradleInstance;

      if (request) {
        await this.requestGradleSnapshot(
          instance.metadata.id,
          await this.resolveGradleClient(target),
          request,
        );
      } else if (wantsRestore(snapshot)) {
        await this.awaitCacheRestore(instance.metadata.id, 'gradle');
      }

      if (flags.json) {
        this.outputJson(createdInstanceOutput(instance, consoleUrl));
        return;
      }
      if (this.isQuietEnabled()) {
        this.output(instance.metadata.id);
        return;
      }
      this.output(`Created gradle instance: ${instance.metadata.id}`);
      this.output(`Console URL: ${consoleUrl}`);
      this.output(`Region: ${instance.spec.region}`);
      this.output(`Build with: lim gradle build --id ${instance.metadata.id}`);
    });
  }
}
