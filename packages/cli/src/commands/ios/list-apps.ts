import { Flags } from '@oclif/core';
import { BaseCommand } from '../../base-command';
import {
  getIosInstanceClient,
  ensureDaemonSession,
  sendSessionCommand,
} from '../../lib/instance-client-factory';

export default class IosListApps extends BaseCommand {
  static summary = 'List installed apps on a running iOS instance';
  static description =
    'List the apps currently installed on a running iOS instance, including bundle identifiers, display names, install types, PIDs for running apps, and when each user app was installed. ' +
    "The install time is the current build's, as the simulator records it: installing an update or restoring a snapshot resets it. " +
    'The JSON output gives it as installedAt in epoch milliseconds and omits it for system apps and when the simulator recorded none; it omits pid for apps that are not running. ' +
    'Use this before `launch-app` if you need to discover the correct bundle ID.';
  static examples = [
    '<%= config.bin %> ios list-apps',
    '<%= config.bin %> ios list-apps --id <instance-ID>',
    '<%= config.bin %> ios list-apps --json',
  ];

  static args = {};

  static flags = {
    ...BaseCommand.baseFlags,
    id: Flags.string({
      description: 'iOS instance ID to inspect. Defaults to the last created iOS instance.',
    }),
  };

  async run(): Promise<void> {
    const { flags } = await this.parse(IosListApps);
    this.setParsedFlags(flags);

    await this.withAuth(async () => {
      const resolvedInstance = this.resolveIosInstance(flags.id);
      const id = resolvedInstance.id;
      let apps: any[];

      if (await ensureDaemonSession(resolvedInstance)) {
        apps = (await sendSessionCommand(id, 'list-apps')) as any[];
      } else {
        const { client, disconnect } = await getIosInstanceClient(this.client, resolvedInstance);
        try {
          apps = await client.listApps();
        } finally {
          disconnect();
        }
      }

      if (flags.json) {
        this.outputJson(apps);
      } else {
        const rows = apps.map((a: any) => [
          a.bundleId,
          a.name,
          a.installType,
          a.pid ?? '',
          typeof a.installedAt === 'number' ? new Date(a.installedAt).toISOString() : '',
        ]);
        this.outputTable(['Bundle ID', 'Name', 'Install Type', 'PID', 'Installed'], rows);
      }
    });
  }
}
