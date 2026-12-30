import { Flags } from '@oclif/core';
import { BaseCommand } from '../../base-command';

export default class WindowsListApps extends BaseCommand {
  static summary = 'List the apps on a Windows instance';
  static description =
    "List the apps the logged-on user can launch: the Start menu's entries and the installed programs whose " +
    'uninstall entry names their executable. Each has its ID, the executable path of a desktop app such as ' +
    'C:\\Windows\\notepad.exe or the AppUserModelID of a packaged one, its name, its install type (system for apps ' +
    'that are part of Windows, user for any other) and, while it runs, its PID. The JSON output names the ID ' +
    'bundleId and omits pid for apps that are not running. Use this before `launch-app` or `terminate-app` to find ' +
    "an app's ID.";
  static examples = [
    '<%= config.bin %> windows list-apps',
    '<%= config.bin %> windows list-apps --id <instance-ID>',
    '<%= config.bin %> windows list-apps --json',
  ];

  static flags = {
    ...BaseCommand.baseFlags,
    id: Flags.string({ description: 'Windows instance ID. Defaults to the last created Windows instance.' }),
  };

  async run(): Promise<void> {
    const { flags } = await this.parse(WindowsListApps);
    this.setParsedFlags(flags);
    await this.withAuth(async () => {
      const { client } = await this.resolveWindowsClient(flags.id);
      const apps = await client.listApps();
      if (flags.json) {
        this.outputJson(apps);
      } else {
        this.outputTable(
          ['App ID', 'Name', 'Install Type', 'PID'],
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
