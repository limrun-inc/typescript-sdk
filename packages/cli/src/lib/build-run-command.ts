import { secretEnvFlags, secretFileFlags } from './secret-env-flags';
import { parseSecretEnv, parseSecretFiles } from './secret-env';
import { Args, Flags } from '@oclif/core';
import { BaseCommand } from '../base-command';
import { buildSnapshotFlags, snapshotFlags } from './cache-flags';
import { parseSnapshotConfig } from './cache';
import { syncFlags, syncOptionsFromFlags } from './sync-flags';
import { syncBuildProject, streamBuildCommand } from './build-command-helpers';
import { parseEnvEntries } from './env-entries';

export function buildRunCommand(platform: 'xcode' | 'gradle'): typeof BaseCommand {
  return class BuildRun extends BaseCommand {
    static summary = `Run a command on a ${platform} sandbox`;
    static description =
      'Sync the current directory, then run a one-shot shell command in the remote workspace with streamed output.';

    static examples = [
      `<%= config.bin %> ${platform} run -- make api`,
      `<%= config.bin %> ${platform} run apps/api -- make generate`,
      `<%= config.bin %> ${platform} run --env API_ENV=development -- npm run generate`,
      `<%= config.bin %> ${platform} run --no-sync -- mise run build`,
    ];

    static args = {
      cwd: Args.string({
        description: 'Remote working directory relative to the synced workspace root. Defaults to ".".',
        required: false,
        default: '.',
      }),
    };

    static flags = {
      ...BaseCommand.baseFlags,
      ...secretEnvFlags,
      ...secretFileFlags,
      ...syncFlags,
      ...(platform === 'gradle' ? buildSnapshotFlags : snapshotFlags),
      ...(platform === 'gradle' ? BaseCommand.gradleTunnelFlags : {}),
      id: Flags.string({
        description: `${platform} instance ID to run on. Defaults to the most recent standalone ${platform} target.`,
      }),
      env: Flags.string({
        description: 'Environment variable in KEY=VALUE form. Repeat for multiple variables.',
        multiple: true,
        multipleNonGreedy: true,
      }),
      timeout: Flags.integer({
        description: 'Server-side command timeout in seconds. Defaults to 3600, max 21600.',
        min: 1,
        max: 21600,
      }),
      'no-sync': Flags.boolean({
        description: 'Skip syncing the current directory before running the command.',
        default: false,
      }),
    };

    async run(): Promise<void> {
      const delimiter = this.argv.indexOf('--');
      if (delimiter < 0) {
        this.error(`Separate the remote command with --, for example: lim ${platform} run -- make api`);
      }
      const commandArgs = this.argv.slice(delimiter + 1);
      if (commandArgs.length === 0) {
        this.error('A command is required after `--`.');
      }
      const { args, flags } = await this.parse(BuildRun, this.argv.slice(0, delimiter));
      this.setParsedFlags(flags);

      const env = parseEnvEntries(flags.env ?? [], (message) => this.error(message));
      const commandLine =
        commandArgs.length === 1 ? commandArgs[0] : commandArgs.map(quoteShellArgument).join(' ');

      await this.withAuth(async () => {
        const { target, client } = await this.resolveBuildToolClient(platform, flags.id);
        const snapshot = parseSnapshotConfig(flags);
        if (snapshot) await this.applyBuildCacheToTarget(target, snapshot, platform);
        const envFromSecret = parseSecretEnv(flags['env-from-secret']);
        const fileFromSecret = parseSecretFiles(flags['file-from-secret']);
        await this.ensureSecretPermissions(target.id, envFromSecret, fileFromSecret);

        // The build sandbox hosts no simulators, so simctl install/boot/launch
        // is denied there. Steer to the attach flow before the command runs.
        if (platform === 'xcode' && /\bsimctl\b/.test(commandLine)) {
          this.info(
            `Note: the ${platform} sandbox does not host simulators, so simctl cannot install or launch apps here. ` +
              'Create a cloud iOS simulator attached to this instance instead; it gets the latest build installed ' +
              'right away and every next build installed and reloaded automatically:\n' +
              `  lim ios create --attach ${target.id}`,
          );
        }

        if (!flags['no-sync']) {
          await syncBuildProject(client, syncOptionsFromFlags(flags), (message) => this.info(message));
        }

        this.info(`Running in ${args.cwd ?? '.'}: ${commandLine}`);
        const proc = client.run(commandLine, {
          cwd: args.cwd ?? '.',
          envFromSecret,
          fileFromSecret,
          ...(env && { env }),
          ...(flags.timeout !== undefined && { timeoutSeconds: flags.timeout }),
        });
        await streamBuildCommand(
          proc,
          (message, options) => this.error(message, options),
          'Command failed',
          this.isJsonEnabled() ? (result) => this.outputJson(result) : undefined,
        );
      });
    }
  };
}

function quoteShellArgument(value: string): string {
  return `'${value.split("'").join("'\"'\"'")}'`;
}
