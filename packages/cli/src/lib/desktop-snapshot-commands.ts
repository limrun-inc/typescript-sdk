import { Args, Flags } from '@oclif/core';
import { BaseCommand } from '../base-command';
import { formatBytes } from './bytes';
import { desktopLabels, type ScreenPlatform } from './desktop-platform';
import { snapshotCompat, snapshotKinds, snapshotNouns } from './desktop-snapshot';

const nameArg = { name: Args.string({ required: true, description: 'Exact snapshot (asset) name.' }) };

/** `lim <platform> snapshot list`: the platform's snapshot assets the credential can read. */
export function desktopSnapshotListCommand(platform: ScreenPlatform): typeof BaseCommand {
  const label = desktopLabels[platform];
  const kind = snapshotKinds[platform];
  const noun = snapshotNouns[platform];
  return class DesktopSnapshotList extends BaseCommand {
    static summary = `List ${label} snapshots`;
    static description = `List saved ${label} ${noun}s, the assets of kind ${kind} your credential can read, newest first.`;
    static examples = [
      `<%= config.bin %> ${platform} snapshot list`,
      `<%= config.bin %> ${platform} snapshot list --prefix my-`,
    ];

    static flags = {
      ...BaseCommand.baseFlags,
      prefix: Flags.string({ description: 'Only snapshots whose name starts with this literal prefix.' }),
    };

    async run(): Promise<void> {
      const { flags } = await this.parse(DesktopSnapshotList);
      this.setParsedFlags(flags);
      await this.withAuth(async () => {
        const snapshots = await this.client.assets.list({
          kindFilter: kind,
          ...(flags.prefix && { namePrefixFilter: flags.prefix }),
        });
        if (flags.json) {
          this.outputJson(snapshots);
          return;
        }
        this.outputTable(
          ['Name', label, 'Size', 'Saved at'],
          snapshots.map((s) => [
            s.name,
            s.metadata?.compatKey ?? '',
            s.sizeBytes ? formatBytes(s.sizeBytes) : 'Not saved',
            s.publishedAt ?? '',
          ]),
        );
      });
    }
  };
}

/** `lim <platform> snapshot get`: one snapshot asset by its exact name. */
export function desktopSnapshotGetCommand(platform: ScreenPlatform): typeof BaseCommand {
  const label = desktopLabels[platform];
  const kind = snapshotKinds[platform];
  const noun = snapshotNouns[platform];
  return class DesktopSnapshotGet extends BaseCommand {
    static summary = `Get a ${label} snapshot`;
    static description = `Show a saved ${label} ${noun}: its asset, the ${snapshotCompat[platform]} it restores onto, size and checksum.`;
    static examples = [`<%= config.bin %> ${platform} snapshot get my-snapshot`];

    static args = nameArg;
    static flags = { ...BaseCommand.baseFlags };

    async run(): Promise<void> {
      const { args, flags } = await this.parse(DesktopSnapshotGet);
      this.setParsedFlags(flags);
      await this.withAuth(async () => {
        const [snapshot] = await this.client.assets.list({ kindFilter: kind, nameFilter: args.name });
        if (!snapshot) this.error(`No ${label} snapshot named ${args.name}.`);
        if (flags.json) {
          this.outputJson(snapshot);
          return;
        }
        this.outputTable(
          ['Field', 'Value'],
          [
            ['Name', snapshot.name],
            ['Asset ID', snapshot.id],
            [label, snapshot.metadata?.compatKey ?? ''],
            ['Size (bytes)', String(snapshot.sizeBytes ?? '')],
            ['Uncompressed (bytes)', String(snapshot.metadata?.uncompressedSizeBytes ?? '')],
            ['Encrypted', snapshot.metadata?.format?.includes('limcrypt') ? 'yes' : 'no'],
            ['SHA-256', snapshot.sha256 ?? ''],
            ['Saved at', snapshot.publishedAt ?? ''],
            ['Saved by', snapshot.metadata?.sourceInstanceId ?? ''],
          ],
        );
      });
    }
  };
}

/** `lim <platform> snapshot delete`: removes one snapshot asset and its archive. */
export function desktopSnapshotDeleteCommand(platform: ScreenPlatform): typeof BaseCommand {
  const label = desktopLabels[platform];
  const kind = snapshotKinds[platform];
  const noun = snapshotNouns[platform];
  return class DesktopSnapshotDelete extends BaseCommand {
    static summary = `Delete a ${label} snapshot`;
    static description = `Permanently delete a saved ${label} ${noun}, its asset and archive. A running instance with this key saves it again when it terminates.`;
    static examples = [`<%= config.bin %> ${platform} snapshot delete my-snapshot`];

    static args = nameArg;
    static flags = { ...BaseCommand.baseFlags };

    async run(): Promise<void> {
      const { args, flags } = await this.parse(DesktopSnapshotDelete);
      this.setParsedFlags(flags);
      await this.withAuth(async () => {
        const [snapshot] = await this.client.assets.list({ kindFilter: kind, nameFilter: args.name });
        if (!snapshot) this.error(`No ${label} snapshot named ${args.name}.`);
        await this.client.assets.delete(snapshot.id);
        this.outputResult(
          { ok: true, name: args.name, id: snapshot.id },
          `Deleted ${label} snapshot ${args.name}`,
        );
      });
    }
  };
}
