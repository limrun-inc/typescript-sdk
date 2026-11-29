import path from 'path';
import { Args, Flags } from '@oclif/core';
import { BaseCommand } from '../../base-command';
import { syncFlags } from '../../lib/sync-flags';
import { compileIgnorePatterns } from '../../lib/ignore-patterns';
import { formatDurationMs } from '../../lib/duration';
import { formatBytes } from '../../lib/bytes';

export default class MacosSync extends BaseCommand {
  static summary = 'Sync a local folder into a macOS instance';
  static description =
    "Upload a local folder (or the current working directory) into the guest. The first sync sends every file; later syncs, and each change with --watch, send only what changed. Files the local folder no longer has are removed from the guest folder, and the folder's .gitignore files apply. The files belong to the guest user, so `macos run --cwd <destination>` builds in them, and a disk snapshot keeps them.";

  static examples = [
    '<%= config.bin %> macos sync',
    '<%= config.bin %> macos sync ./MyApp --watch',
    '<%= config.bin %> macos sync ./MyApp --destination Projects/MyApp',
    '<%= config.bin %> macos run --cwd sync/MyApp -- swift build',
  ];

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
    id: Flags.string({ description: 'macOS instance ID. Defaults to the last created macOS instance.' }),
    destination: Flags.string({
      description:
        "Guest folder to sync into, absolute or relative to the guest user's home. Defaults to sync/<local folder name>.",
    }),
    watch: Flags.boolean({
      description: 'Keep watching the local folder and sync each change',
      default: false,
      allowNo: true,
    }),
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(MacosSync);
    this.setParsedFlags(flags);
    const localFolder = path.resolve(args.path ?? process.cwd());

    await this.withAuth(async () => {
      const { id, client } = await this.resolveMacosClient(flags.id);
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
      if (!flags.json) this.output(`Watching for changes into ${result.destination}. Press Ctrl+C to stop.`);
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
}
