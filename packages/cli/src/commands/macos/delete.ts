import { NotFoundError } from '@limrun/api';
import { Args } from '@oclif/core';
import { BaseCommand } from '../../base-command';
import { clearLastInstanceId } from '../../lib/config';
import { stopDaemon } from '../../lib/daemon';
import { waitSnapshotFlag } from '../../lib/cache-flags';
import { waitDesktopSnapshotSave } from '../../lib/desktop-snapshot';

export default class MacosDelete extends BaseCommand {
  static summary = 'Delete a macOS instance';
  static description = 'Delete a macOS instance by ID. Everything on its disk is discarded.';
  static examples = [
    '<%= config.bin %> macos delete',
    '<%= config.bin %> macos delete <ID>',
    '<%= config.bin %> macos delete --wait-snapshot',
  ];

  static args = {
    id: Args.string({
      description: 'macOS instance ID to delete. Defaults to the last created macOS instance.',
      required: false,
    }),
  };

  static flags = {
    ...BaseCommand.baseFlags,
    id: BaseCommand.instanceIdFlag,
    'wait-snapshot': waitSnapshotFlag,
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(MacosDelete);
    const requestedId = this.requestedInstanceId(args.id, flags.id);
    this.setParsedFlags(flags);

    await this.withAuth(async () => {
      const id = this.resolveMacosTarget(requestedId).id;
      try {
        await this.client.macosInstances.delete(id);
      } catch (err) {
        if (!(err instanceof NotFoundError)) {
          throw err;
        }
      }
      stopDaemon(id);
      clearLastInstanceId(id);
      // The instance is held until its snapshot is saved, so the save is reported first.
      if (
        flags['wait-snapshot'] &&
        !(await waitDesktopSnapshotSave('macos', this.client, id, (line) => this.info(line)))
      ) {
        this.error('The snapshot was not published.');
      }
      this.outputResult({ ok: true, id }, `Deleted macOS instance: ${id}`);
    });
  }
}
