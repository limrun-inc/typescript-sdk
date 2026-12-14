import { Flags } from '@oclif/core';
import { BaseCommand } from '../base-command';
import { desktopIdFlag, type DesktopPlatform } from './desktop-platform';
import { parseEnvEntries } from './env-entries';

const envName = /^[A-Za-z_][A-Za-z0-9_]{0,127}$/;
const labels = { xcode: 'an Xcode', gradle: 'a Gradle', macos: 'a macOS', windows: 'a Windows' } as const;

/**
 * `lim <platform> setenv`: variables the instance adds to every later command, kept in its memory
 * until it ends. Values may be secrets: the instance answers with names only.
 */
export function setenvCommand(platform: 'xcode' | 'gradle' | DesktopPlatform): typeof BaseCommand {
  const commands =
    platform === 'xcode' ? 'run, build and test'
    : platform === 'gradle' ? 'run and build'
    : 'run';
  return class Setenv extends BaseCommand {
    static summary = `Set environment variables for every later command on ${labels[platform]} instance`;
    static description =
      `Every later ${commands} command on the instance gets the variables, as if it passed them with --env. ` +
      "A command's own --env entry for the same name wins. The instance keeps the values in memory until it ends, " +
      'so they can hold secrets; it never answers with a value. --unset and --clear apply before new values. ' +
      'Without arguments it lists the names it keeps.';
    static strict = false;
    static examples = [
      `<%= config.bin %> ${platform} setenv NPM_TOKEN=abc123 NODE_ENV=production`,
      `<%= config.bin %> ${platform} setenv --unset NODE_ENV`,
      `<%= config.bin %> ${platform} setenv --clear`,
      `<%= config.bin %> ${platform} setenv`,
    ];
    static flags = {
      ...BaseCommand.baseFlags,
      id:
        platform === 'xcode' || platform === 'gradle' ?
          Flags.string({ description: 'Instance ID. Defaults to the current target.' })
        : desktopIdFlag(platform),
      unset: Flags.string({
        description: 'Remove a variable by name. Repeat for multiple names.',
        multiple: true,
        multipleNonGreedy: true,
      }),
      clear: Flags.boolean({ description: 'Remove every variable before applying new ones.' }),
    };

    async run(): Promise<void> {
      const { argv, flags } = await this.parse(Setenv);
      this.setParsedFlags(flags);
      const set = parseEnvEntries(argv as string[], (message) => this.error(message), 'variable') ?? [];
      const unset = flags.unset ?? [];
      for (const name of unset) {
        if (!envName.test(name)) this.error(`Invalid environment variable name ${JSON.stringify(name)}.`);
      }
      const update = set.length > 0 || unset.length > 0 || flags.clear;

      await this.withAuth(async () => {
        const { id, client } =
          platform === 'xcode' || platform === 'gradle' ?
            await this.resolveBuildToolClient(platform, flags.id, 'existing').then(({ target, client }) => ({
              id: target.id,
              client,
            }))
          : await this.resolvePlatformClient(platform, flags.id);
        const names =
          update ?
            await client.setEnv({ set, unset, ...(flags.clear && { clear: true }) })
          : await client.getEnv();
        this.outputResult(
          { instanceId: id, names },
          names.length === 0 ? `No variables set on ${id}.` : `Variables on ${id}: ${names.join(', ')}`,
        );
      });
    }
  };
}
