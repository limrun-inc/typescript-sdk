import { Args } from '@oclif/core';
import { BaseCommand } from '../../base-command';
import { loadLastWindowsInstance } from '../../lib/config';
import { instanceProxyLine, managedProxyLine } from '../../lib/proxy';
import { envInstanceTarget } from '../../lib/set-instance';

export default class WindowsGet extends BaseCommand {
  static summary = 'Get a Windows instance';
  static description =
    'Show details of a Windows instance by ID. Falls back to listing Windows instances when no ID is given and no recent instance is remembered.';
  static examples = ['<%= config.bin %> windows get', '<%= config.bin %> windows get <ID>'];

  static args = {
    id: Args.string({
      description:
        'Windows instance ID. Defaults to the last created Windows instance; lists instances when none is remembered.',
      required: false,
    }),
  };

  static flags = { ...BaseCommand.baseFlags, id: BaseCommand.instanceIdFlag };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(WindowsGet);
    const requestedId = this.requestedInstanceId(args.id, flags.id);
    this.setParsedFlags(flags);

    if (!requestedId && !envInstanceTarget('windows') && !loadLastWindowsInstance()) {
      this.info('No recent Windows instance found. Listing Windows instances instead.');
      await this.runListFallback('windows:list');
      return;
    }

    await this.withAuth(async () => {
      const instance = await this.client.windowsInstances.get(this.resolveWindowsTarget(requestedId).id);
      if (flags.json) {
        this.outputJson(instance);
        return;
      }
      this.outputTable(
        ['ID', 'Name', 'Region', 'State', 'Console URL'],
        [
          [
            instance.metadata.id,
            instance.metadata.displayName || '',
            instance.spec.region,
            instance.status.state,
            this.consoleStreamUrl(instance.metadata.id),
          ],
        ],
      );
      this.outputTerminationReason(instance.status);
      if (instance.status.terminationReason === 'ProxyFailed') {
        this.output(instance.status.errorMessage || 'The instance could not start its proxy.');
      }
      // The published SDK's Windows type predates proxies; the API reports them all the same.
      const spec = instance.spec as {
        proxy?: { name: string; domains: string[] };
        residentialProxy?: boolean;
        proxyCountry?: string;
      };
      if (spec.proxy) this.output(instanceProxyLine(spec.proxy));
      if (spec.residentialProxy) this.output(managedProxyLine(spec.proxyCountry));
    });
  }
}
