import { NotFoundError } from '@limrun/api';
import { Args } from '@oclif/core';
import { BaseCommand } from '../../base-command';
import { clearLastInstanceId } from '../../lib/config';
import { stopDaemon } from '../../lib/daemon';

export default class IosDelete extends BaseCommand {
  static summary = 'Delete an iOS instance';
  static description = 'Delete an existing iOS instance by ID and remove any cached local metadata for it.';
  static examples = [
    '<%= config.bin %> ios delete',
    '<%= config.bin %> ios delete <ID>',
    '<%= config.bin %> ios delete ios_abc123',
  ];

  static args = {
    id: Args.string({
      description: 'iOS instance ID to delete. Defaults to the last created iOS instance.',
      required: false,
    }),
  };

  static flags = { ...BaseCommand.baseFlags, id: BaseCommand.instanceIdFlag };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(IosDelete);
    const requestedId = this.requestedInstanceId(args.id, flags.id);
    this.setParsedFlags(flags);

    await this.withAuth(async () => {
      const resolvedInstance = this.resolveIosInstance(requestedId);
      const id = resolvedInstance.id;
      try {
        await this.client.iosInstances.delete(id);
      } catch (err) {
        if (!(err instanceof NotFoundError)) {
          throw err;
        }
      }

      stopDaemon(id);
      clearLastInstanceId(id);
      this.outputResult({ ok: true, id }, `Deleted iOS instance: ${id}`);
    });
  }
}
