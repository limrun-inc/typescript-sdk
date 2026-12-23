import { Flags } from '@oclif/core';
import { BaseCommand } from '../../base-command';

export default class ChromeList extends BaseCommand {
  static summary = 'List Chrome instances';
  static description =
    'List Chrome instances in your account. By default only ready instances are shown; use `--all` or `--state` to inspect other lifecycle states.';
  static examples = [
    '<%= config.bin %> chrome list',
    '<%= config.bin %> chrome list --all',
    '<%= config.bin %> chrome list --label-selector env=dev',
  ];

  static flags = {
    ...BaseCommand.baseFlags,
    state: Flags.string({
      description:
        'Lifecycle states to filter by, comma-separated: unknown, creating, assigned, ready, terminating, or terminated',
    }),
    'label-selector': Flags.string({
      description: 'Comma-separated label filters, for example env=prod,team=web',
    }),
    all: Flags.boolean({
      description: 'Show all states instead of defaulting to ready instances only',
      default: false,
    }),
  };

  async run(): Promise<void> {
    const { flags } = await this.parse(ChromeList);
    this.setParsedFlags(flags);

    await this.withAuth(async () => {
      const params: { state?: string; labelSelector?: string } = {};
      if (flags.state) {
        params.state = flags.state;
      } else if (!flags.all) {
        params.state = 'ready';
      }
      if (flags['label-selector']) params.labelSelector = flags['label-selector'];

      const instances = await this.client.chromeInstances.list(params);
      const items = instances.items ?? instances.getPaginatedItems();
      if (flags.json) {
        this.outputJson(items);
        return;
      }
      this.outputTable(
        ['ID', 'Name', 'Region', 'State'],
        items.map((i) => [i.metadata.id, i.metadata.displayName || '', i.spec.region, i.status.state]),
      );
    });
  }
}
