import { NotFoundError } from '@limrun/api';
import { Args } from '@oclif/core';
import { BaseCommand } from '../../base-command';
import { clearLastInstanceId } from '../../lib/config';
import { stopDaemon } from '../../lib/daemon';

export default class AndroidDelete extends BaseCommand {
  static summary = 'Delete an Android instance';
  static description = 'Delete an existing Android instance by ID.';
  static examples = [
    '<%= config.bin %> android delete',
    '<%= config.bin %> android delete <ID>',
    '<%= config.bin %> android delete android_abc123',
  ];

  static args = {
    id: Args.string({
      description: 'Android instance ID to delete. Defaults to the last created Android instance.',
      required: false,
    }),
  };

  static flags = { ...BaseCommand.baseFlags, id: BaseCommand.instanceIdFlag };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(AndroidDelete);
    const requestedId = this.requestedInstanceId(args.id, flags.id);
    this.setParsedFlags(flags);

    await this.withAuth(async () => {
      const resolvedInstance = this.resolveAndroidInstance(requestedId);
      const id = resolvedInstance.id;
      try {
        await this.client.androidInstances.delete(id);
      } catch (err) {
        if (!(err instanceof NotFoundError)) {
          throw err;
        }
      }

      stopDaemon(id);
      clearLastInstanceId(id);
      this.outputResult({ ok: true, id }, `Deleted Android instance: ${id}`);
    });
  }
}
