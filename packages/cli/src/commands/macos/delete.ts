import { NotFoundError } from '@limrun/api';
import { Args } from '@oclif/core';
import { BaseCommand } from '../../base-command';
import { clearLastInstanceId } from '../../lib/config';
import { stopDaemon } from '../../lib/daemon';
import { waitSnapshotFlag } from '../../lib/cache-flags';
import { deleteFollowingSave } from '../../lib/desktop-snapshot';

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
      const remove = async () => {
        let existed = true;
        try {
          await this.client.macosInstances.delete(id);
        } catch (err) {
          if (!(err instanceof NotFoundError)) {
            throw err;
          }
          existed = false;
        }
        stopDaemon(id);
        clearLastInstanceId(id);
        return existed;
      };
      // The instance is held until its save ends, so the save is reported before the deletion.
      if (flags['wait-snapshot']) {
        await deleteFollowingSave('macos', this.client, id, remove, (line) => this.info(line));
      } else {
        await remove();
      }
      this.outputResult({ ok: true, id }, `Deleted macOS instance: ${id}`);
    });
  }
}
