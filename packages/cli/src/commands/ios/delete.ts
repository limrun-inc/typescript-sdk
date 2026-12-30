import { NotFoundError } from '@limrun/api';
import { Args, Flags } from '@oclif/core';
import { BaseCommand } from '../../base-command';
import { clearLastInstanceId } from '../../lib/config';
import { stopDaemon } from '../../lib/daemon';
import { deleteFollowingSave } from '../../lib/desktop-snapshot';

export default class IosDelete extends BaseCommand {
  static summary = 'Delete an iOS instance';
  static description = 'Delete an existing iOS instance by ID and remove any cached local metadata for it.';
  static examples = [
    '<%= config.bin %> ios delete',
    '<%= config.bin %> ios delete <ID>',
    '<%= config.bin %> ios delete ios_abc123',
    '<%= config.bin %> ios delete --wait-snapshot',
  ];

  static args = {
    id: Args.string({
      description: 'iOS instance ID to delete. Defaults to the last created iOS instance.',
      required: false,
    }),
  };

  static flags = {
    ...BaseCommand.baseFlags,
    id: BaseCommand.instanceIdFlag,
    'wait-snapshot': Flags.boolean({
      description:
        'Wait for the simulator snapshot to be saved, reporting each phase, and fail if it is not. Without it the ' +
        'command returns once the deletion is accepted, while the save continues. Use it before you create an ' +
        'instance with the same --snapshot-key.',
      default: false,
    }),
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(IosDelete);
    const requestedId = this.requestedInstanceId(args.id, flags.id);
    this.setParsedFlags(flags);

    await this.withAuth(async () => {
      const id = this.resolveIosInstance(requestedId).id;
      const remove = async () => {
        let existed = true;
        try {
          await this.client.iosInstances.delete(id);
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
      if (flags['wait-snapshot']) {
        await deleteFollowingSave('ios', this.client, id, remove, (line) => this.info(line));
      } else {
        await remove();
      }
      this.outputResult({ ok: true, id }, `Deleted iOS instance: ${id}`);
    });
  }
}
