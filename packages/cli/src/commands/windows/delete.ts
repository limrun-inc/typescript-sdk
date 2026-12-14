import { NotFoundError } from '@limrun/api';
import { Args } from '@oclif/core';
import { BaseCommand } from '../../base-command';
import { clearLastInstanceId } from '../../lib/config';
import { waitSnapshotFlag } from '../../lib/cache-flags';
import { waitDesktopSnapshotSave } from '../../lib/desktop-snapshot';

export default class WindowsDelete extends BaseCommand {
  static summary = 'Delete a Windows instance';
  static description = 'Delete a Windows instance by ID. Everything on its disk is discarded.';
  static examples = [
    '<%= config.bin %> windows delete',
    '<%= config.bin %> windows delete <ID>',
    '<%= config.bin %> windows delete --wait-snapshot',
  ];

  static args = {
    id: Args.string({
      description: 'Windows instance ID to delete. Defaults to the last created Windows instance.',
      required: false,
    }),
  };

  static flags = {
    ...BaseCommand.baseFlags,
    id: BaseCommand.instanceIdFlag,
    'wait-snapshot': waitSnapshotFlag,
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(WindowsDelete);
    const requestedId = this.requestedInstanceId(args.id, flags.id);
    this.setParsedFlags(flags);

    await this.withAuth(async () => {
      const id = this.resolveWindowsTarget(requestedId).id;
      try {
        await this.client.windowsInstances.delete(id);
      } catch (err) {
        if (!(err instanceof NotFoundError)) {
          throw err;
        }
      }
      clearLastInstanceId(id);
      // The instance is held until its snapshot is saved, so the save is reported first.
      if (
        flags['wait-snapshot'] &&
        !(await waitDesktopSnapshotSave('windows', this.client, id, (line) => this.info(line)))
      ) {
        this.error('The snapshot was not published.');
      }
      this.outputResult({ ok: true, id }, `Deleted Windows instance: ${id}`);
    });
  }
}
