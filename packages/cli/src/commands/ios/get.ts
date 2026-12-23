import { Args } from '@oclif/core';
import { BaseCommand } from '../../base-command';
import { instanceProxyLine } from '../../lib/proxy';
import { loadLastIosInstance } from '../../lib/config';

export default class IosGet extends BaseCommand {
  static summary = 'Get details for a specific iOS instance';
  static description =
    'Fetch detailed metadata for a single iOS instance, including region, state, and display name. Falls back to listing all iOS instances when no ID is given and no recent instance is remembered. Use `--json` to inspect the full API response.';
  static examples = ['<%= config.bin %> ios get', '<%= config.bin %> ios get <ID> --json'];

  static args = {
    id: Args.string({
      description:
        'iOS instance ID to fetch. Defaults to the last created iOS instance; lists all instances when none is remembered.',
      required: false,
    }),
  };

  static flags = { ...BaseCommand.baseFlags, id: BaseCommand.instanceIdFlag };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(IosGet);
    const requestedId = this.requestedInstanceId(args.id, flags.id);
    this.setParsedFlags(flags);

    if (!requestedId && !loadLastIosInstance()) {
      this.info('No recent iOS instance found. Listing iOS instances instead.');
      await this.runListFallback('ios:list');
      return;
    }

    await this.withAuth(async () => {
      const resolvedInstance = this.resolveIosInstance(requestedId);
      const instance = await this.client.iosInstances.get(resolvedInstance.id);
      if (flags.json) {
        this.outputJson(instance);
      } else {
        const signedStreamUrl = this.signedStreamUrl(instance.status);
        this.output(`ID: ${instance.metadata.id}`);
        this.output(`Name: ${instance.metadata.displayName || ''}`);
        this.output(`Region: ${instance.spec.region}`);
        this.output(`State: ${instance.status.state}`);
        if (instance.status.terminationReason === 'ProxyFailed') {
          this.output(instance.status.errorMessage || 'The instance could not start its proxy.');
        }
        // A simulator's system proxy carries the proxy, so "all traffic" would claim too much.
        if (instance.spec.proxy) {
          this.output(
            instanceProxyLine(instance.spec.proxy).replace('(all traffic)', '(all proxy-aware HTTP(S))'),
          );
        }
        if ((instance.spec as { residentialProxy?: boolean }).residentialProxy) {
          const country = (instance.spec as { proxyCountry?: string }).proxyCountry;
          this.output(
            `Proxy: managed, run by Limrun (system proxy)${country ? `, exits in ${country}` : ''}`,
          );
        }
        if (instance.status.terminationReason)
          this.output(`Termination Reason: ${instance.status.terminationReason}`);
        this.output(`Console URL: ${this.consoleStreamUrl(instance.metadata.id)}`);
        if (instance.status.apiUrl) this.output(`API URL: ${instance.status.apiUrl}`);
        if (signedStreamUrl) this.output(`Signed Stream URL: ${signedStreamUrl}`);
      }
    });
  }
}
