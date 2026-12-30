import { Args } from '@oclif/core';
import { BaseCommand } from '../../base-command';
import { chromeCdpUrl } from '../../lib/chrome-cdp';
import { loadLastChromeInstance } from '../../lib/config';
import { envInstanceTarget } from '../../lib/set-instance';

export default class ChromeGet extends BaseCommand {
  static summary = 'Get a Chrome instance';
  static description =
    'Show details of a Chrome instance by ID, including the Console URL that shows it live and the CDP URL a ' +
    'Chrome DevTools Protocol client connects to. The token that URL takes as a Bearer Authorization header ' +
    'is status.token in the --json output. ' +
    'Falls back to listing Chrome instances when no ID is given and no recent instance is remembered.';
  static examples = [
    '<%= config.bin %> chrome get',
    '<%= config.bin %> chrome get <ID>',
    '<%= config.bin %> chrome get <ID> --json',
  ];

  static args = {
    id: Args.string({
      description:
        'Chrome instance ID. Defaults to the last created Chrome instance; lists instances when none is remembered.',
      required: false,
    }),
  };

  static flags = { ...BaseCommand.baseFlags, id: BaseCommand.instanceIdFlag };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(ChromeGet);
    const requestedId = this.requestedInstanceId(args.id, flags.id);
    this.setParsedFlags(flags);

    if (!requestedId && !envInstanceTarget('chrome') && !loadLastChromeInstance()) {
      this.info('No recent Chrome instance found. Listing Chrome instances instead.');
      await this.runListFallback('chrome:list');
      return;
    }

    await this.withAuth(async () => {
      const instance = await this.client.chromeInstances.get(this.resolveChromeTarget(requestedId).id);
      const cdpUrl = chromeCdpUrl(instance.status.apiUrl);
      if (flags.json) {
        this.outputJson({ ...instance, ...(cdpUrl && { cdpUrl }) });
        return;
      }
      this.outputTable(
        ['ID', 'Name', 'Region', 'State', 'Console URL', 'CDP URL'],
        [
          [
            instance.metadata.id,
            instance.metadata.displayName || '',
            instance.spec.region,
            instance.status.state,
            this.consoleStreamUrl(instance.metadata.id),
            cdpUrl ?? '',
          ],
        ],
      );
      this.outputTerminationReason(instance.status);
      if (instance.status.terminationReason === 'ProxyFailed') {
        this.output(instance.status.errorMessage || 'The instance could not start its proxy.');
      }
    });
  }
}
