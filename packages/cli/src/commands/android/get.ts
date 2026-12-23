import { Args } from '@oclif/core';
import { BaseCommand } from '../../base-command';
import { instanceProxyLine, managedProxyLine } from '../../lib/proxy';
import { loadLastAndroidInstance } from '../../lib/config';

export default class AndroidGet extends BaseCommand {
  static summary = 'Get details for a specific Android instance';
  static description =
    'Fetch detailed metadata for a single Android instance, including region, state, and display name. Falls back to listing all Android instances when no ID is given and no recent instance is remembered. Use `--json` to inspect the full API response.';
  static examples = ['<%= config.bin %> android get', '<%= config.bin %> android get <ID> --json'];

  static args = {
    id: Args.string({
      description:
        'Android instance ID to fetch. Defaults to the last created Android instance; lists all instances when none is remembered.',
      required: false,
    }),
  };

  static flags = { ...BaseCommand.baseFlags, id: BaseCommand.instanceIdFlag };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(AndroidGet);
    const requestedId = this.requestedInstanceId(args.id, flags.id);
    this.setParsedFlags(flags);

    if (!requestedId && !loadLastAndroidInstance()) {
      this.info('No recent Android instance found. Listing Android instances instead.');
      await this.runListFallback('android:list');
      return;
    }

    await this.withAuth(async () => {
      const resolvedInstance = this.resolveAndroidInstance(requestedId);
      const instance = await this.client.androidInstances.get(resolvedInstance.id);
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
        if (instance.spec.proxy) this.output(instanceProxyLine(instance.spec.proxy));
        if ((instance.spec as { residentialProxy?: boolean }).residentialProxy) {
          this.output(managedProxyLine((instance.spec as { proxyCountry?: string }).proxyCountry));
        }
        if (instance.status.terminationReason)
          this.output(`Termination Reason: ${instance.status.terminationReason}`);
        this.output(`Console URL: ${this.consoleStreamUrl(instance.metadata.id)}`);
        if (instance.status.apiUrl) this.output(`API URL: ${instance.status.apiUrl}`);
        if (instance.status.adbWebSocketUrl)
          this.output(`ADB WebSocket URL: ${instance.status.adbWebSocketUrl}`);
        if (signedStreamUrl) this.output(`Signed Stream URL: ${signedStreamUrl}`);
      }
    });
  }
}
