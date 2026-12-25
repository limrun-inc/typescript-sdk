import path from 'path';
import { Args, Flags } from '@oclif/core';
import { BaseCommand } from '../base-command';
import { syncFlags } from './sync-flags';
import { compileIgnorePatterns } from './ignore-patterns';
import { formatDurationMs } from './duration';
import { formatBytes } from './bytes';
import { desktopIdFlag, desktopLabels, guestPaths, type DesktopPlatform } from './desktop-platform';

const syncHelp = {
  macos: {
    owner:
      'The files belong to the guest user, so `macos run --cwd <destination>` builds in them, and a disk snapshot keeps them.',
    destination:
      "Guest folder to sync into, absolute or relative to the guest user's home. Defaults to ~/<local folder name>.",
    examples: [
      '<%= config.bin %> macos sync',
      '<%= config.bin %> macos sync ./MyApp --watch',
      '<%= config.bin %> macos sync ./MyApp --destination Projects/MyApp',
      '<%= config.bin %> macos run --cwd MyApp -- swift build',
    ],
  },
  windows: {
    owner:
      'The files inherit the permissions of the folder they land in, so `windows run --cwd <destination>` builds in them.',
    destination: `Guest folder to sync into, ${guestPaths.windows.form}. Defaults to ~\\<local folder name>.`,
    examples: [
      '<%= config.bin %> windows sync',
      '<%= config.bin %> windows sync ./MyApp --watch',
      "<%= config.bin %> windows sync ./MyApp --destination 'C:\\work\\MyApp'",
      '<%= config.bin %> windows run --cwd MyApp -- dotnet build',
    ],
  },
} as const;

/** `lim <platform> sync`: a local folder kept in step with a guest folder. */
export function desktopSyncCommand(platform: DesktopPlatform): typeof BaseCommand {
  const help = syncHelp[platform];
  return class DesktopSync extends BaseCommand {
    static summary = `Sync a local folder into a ${desktopLabels[platform]} instance`;
    static description = `Upload a local folder (or the current working directory) into the guest. The first sync sends every file; later syncs, and each change with --watch, send only what changed. Files the local folder no longer has are removed from the guest folder, and the folder's .gitignore files apply. ${help.owner}`;

    static examples = [...help.examples];

    static args = {
      path: Args.string({
        description: 'Local folder to sync. Defaults to the current working directory.',
        required: false,
      }),
    };

    static flags = {
      ...BaseCommand.baseFlags,
      'basis-cache-dir': syncFlags['basis-cache-dir'],
      ignore: syncFlags.ignore,
      include: syncFlags.include,
      id: desktopIdFlag(platform),
      destination: Flags.string({ description: help.destination }),
      watch: Flags.boolean({
        description: 'Keep watching the local folder and sync each change',
        default: false,
        allowNo: true,
      }),
    };

    async run(): Promise<void> {
      const { args, flags } = await this.parse(DesktopSync);
      this.setParsedFlags(flags);
      const localFolder = path.resolve(args.path ?? process.cwd());

      await this.withAuth(async () => {
        const { id, client } = await this.resolvePlatformClient(platform, flags.id);
        this.info(`Syncing ${localFolder} to instance ${id}...`);
        const result = await client.sync(localFolder, {
          watch: flags.watch,
          ...(flags.destination ? { destination: flags.destination } : {}),
          ...(flags['basis-cache-dir'] ? { basisCacheDir: flags['basis-cache-dir'] } : {}),
          ...(flags.ignore?.length ? { ignore: compileIgnorePatterns(flags.ignore) } : {}),
          ...(flags.include?.length ? { include: compileIgnorePatterns(flags.include) } : {}),
          onSyncComplete: (event) => {
            if (flags.json && flags.watch) this.outputEvent(event);
            if (!flags.json) {
              this.output(
                `Sync completed in ${formatDurationMs(event.durationMs)} (${formatBytes(
                  event.bytesSent,
                )} sent).`,
              );
            }
          },
        });

        if (!flags.watch || !result.stopWatching) {
          const { stopWatching: _stopWatching, ...data } = result;
          this.outputResult(data, `Synced to ${result.destination}`);
          client.disconnect();
          return;
        }
        if (!flags.json)
          this.output(`Watching for changes into ${result.destination}. Press Ctrl+C to stop.`);
        await new Promise<void>((resolve) => {
          const keepAlive = setInterval(() => {}, 1 << 30);
          let shuttingDown = false;
          const shutdown = () => {
            if (shuttingDown) return;
            shuttingDown = true;
            clearInterval(keepAlive);
            process.off('SIGINT', shutdown);
            process.off('SIGTERM', shutdown);
            void (async () => {
              try {
                await result.stopWatching!();
              } catch (err) {
                this.warn(
                  `Failed to stop the watcher cleanly: ${err instanceof Error ? err.message : String(err)}`,
                );
              } finally {
                client.disconnect();
                resolve();
              }
            })();
          };
          process.on('SIGINT', shutdown);
          process.on('SIGTERM', shutdown);
        });
      });
    }
  };
}
