import { NotFoundError } from '@limrun/api';
import { Args } from '@oclif/core';
import { BaseCommand } from '../../base-command';
import { clearLastInstanceId } from '../../lib/config';
import { waitSnapshotFlag } from '../../lib/cache-flags';
import { deleteFollowingSave } from '../../lib/desktop-snapshot';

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
      const remove = async () => {
        let existed = true;
        try {
          await this.client.windowsInstances.delete(id);
        } catch (err) {
          if (!(err instanceof NotFoundError)) {
            throw err;
          }
          existed = false;
        }
        clearLastInstanceId(id);
        return existed;
      };
      // The instance is held until its save ends, so the save is reported before the deletion.
      if (flags['wait-snapshot']) {
        await deleteFollowingSave('windows', this.client, id, remove, (line) => this.info(line));
      } else {
        await remove();
      }
      this.outputResult({ ok: true, id }, `Deleted Windows instance: ${id}`);
    });
  }
}
