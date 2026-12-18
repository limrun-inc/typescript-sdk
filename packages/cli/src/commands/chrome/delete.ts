import { NotFoundError } from '@limrun/api';
import { Args } from '@oclif/core';
import { BaseCommand } from '../../base-command';
import { clearLastInstanceId } from '../../lib/config';

export default class ChromeDelete extends BaseCommand {
  static summary = 'Delete a Chrome instance';
  static description = 'Delete a Chrome instance by ID. The browser and everything in it are discarded.';
  static examples = ['<%= config.bin %> chrome delete', '<%= config.bin %> chrome delete <ID>'];

  static args = {
    id: Args.string({
      description: 'Chrome instance ID to delete. Defaults to the last created Chrome instance.',
      required: false,
    }),
  };

  static flags = { ...BaseCommand.baseFlags, id: BaseCommand.instanceIdFlag };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(ChromeDelete);
    const requestedId = this.requestedInstanceId(args.id, flags.id);
    this.setParsedFlags(flags);

    await this.withAuth(async () => {
      const id = this.resolveChromeTarget(requestedId).id;
      try {
        await this.client.chromeInstances.delete(id);
      } catch (err) {
        if (!(err instanceof NotFoundError)) {
          throw err;
        }
      }
      clearLastInstanceId(id);
      this.outputResult({ ok: true, id }, `Deleted Chrome instance: ${id}`);
    });
  }
}
