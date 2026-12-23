import { NotFoundError } from '@limrun/api';
import { Args } from '@oclif/core';
import { BaseCommand } from '../../base-command';
import { waitSnapshotFlag } from '../../lib/cache-flags';
import { clearLastInstanceId } from '../../lib/config';
import { deleteFollowingSave } from '../../lib/desktop-snapshot';

export default class ChromeDelete extends BaseCommand {
  static summary = 'Delete a Chrome instance';
  static description =
    'Delete a Chrome instance by ID. The browser and everything in it are discarded, except the profile an ' +
    'instance created with --snapshot-key saves.';
  static examples = [
    '<%= config.bin %> chrome delete',
    '<%= config.bin %> chrome delete <ID>',
    '<%= config.bin %> chrome delete --wait-snapshot',
  ];

  static args = {
    id: Args.string({
      description: 'Chrome instance ID to delete. Defaults to the last created Chrome instance.',
      required: false,
    }),
  };

  static flags = {
    ...BaseCommand.baseFlags,
    id: BaseCommand.instanceIdFlag,
    'wait-snapshot': waitSnapshotFlag,
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(ChromeDelete);
    const requestedId = this.requestedInstanceId(args.id, flags.id);
    this.setParsedFlags(flags);

    await this.withAuth(async () => {
      const id = this.resolveChromeTarget(requestedId).id;
      const remove = async () => {
        let existed = true;
        try {
          await this.client.chromeInstances.delete(id);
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
        await deleteFollowingSave('chrome', this.client, id, remove, (line) => this.info(line));
      } else {
        await remove();
      }
      this.outputResult({ ok: true, id }, `Deleted Chrome instance: ${id}`);
    });
  }
}
