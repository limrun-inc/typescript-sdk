import { Flags } from '@oclif/core';
import { BaseCommand } from '../../base-command';

export default class MacosListApps extends BaseCommand {
  static summary = 'List the apps on a macOS instance';
  static description =
    "List the apps the guest user can open: those in /Applications, /System/Applications and the user's Applications " +
    'folder, and any launched from elsewhere. Each has its bundle ID, name, install type (system or user) and, while ' +
    'it runs, its PID. The JSON output omits pid for apps that are not running. Use this before `launch-app` or ' +
    "`app-log` to find an app's bundle ID.";
  static examples = [
    '<%= config.bin %> macos list-apps',
    '<%= config.bin %> macos list-apps --id <instance-ID>',
    '<%= config.bin %> macos list-apps --json',
  ];

  static flags = {
    ...BaseCommand.baseFlags,
    id: Flags.string({ description: 'macOS instance ID. Defaults to the last created macOS instance.' }),
  };

  async run(): Promise<void> {
    const { flags } = await this.parse(MacosListApps);
    this.setParsedFlags(flags);
    await this.withAuth(async () => {
      const { result: apps } = await this.runMacosCommand(flags.id, 'list-apps', [], (client) =>
        client.listApps(),
      );
      if (flags.json) {
        this.outputJson(apps);
      } else {
        this.outputTable(
          ['Bundle ID', 'Name', 'Install Type', 'PID'],
          apps.map((app) => [
            app.bundleId,
            app.name,
            app.installType,
            app.pid === undefined ? '' : String(app.pid),
          ]),
        );
      }
    });
  }
}
