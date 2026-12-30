import { Args } from '@oclif/core';
import { BaseCommand } from '../../base-command';
import { whoAmI } from '../../lib/backend';
import { findProxy } from '../../lib/proxy';

export default class ProxyDelete extends BaseCommand {
  static summary = 'Delete a proxy';
  static description =
    'Delete a saved proxy. Instances using it can no longer reach what it carried: those connections ' +
    'fail and do not fall back to a direct connection. The secrets it named are kept.';
  static examples = ['<%= config.bin %> proxy delete residential'];

  static args = {
    name: Args.string({ description: 'Name of the proxy to delete.', required: true }),
  };

  static flags = { ...BaseCommand.baseFlags };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(ProxyDelete);
    this.setParsedFlags(flags);

    await this.withAuth(async () => {
      const organizationId = await whoAmI(this.client);
      const proxy = await findProxy(this.client, organizationId, args.name);
      await this.client.proxies.delete(proxy.id, { organizationId });
      this.outputResult(
        { ok: true, id: proxy.id },
        `Deleted proxy ${args.name}. Instances using it can no longer reach what it carried.`,
      );
    });
  }
}
