import { Args, Flags } from '@oclif/core';
import { BaseCommand } from '../../base-command';

export default class WindowsTerminateApp extends BaseCommand {
  static summary = 'Terminate an app on a Windows instance';
  static description =
    'Stop every process of an app in the Windows guest. Each is asked to close its windows, and those still ' +
    'running five seconds later are killed. Name the app by its ID from `lim windows list-apps`: the ' +
    "executable's path for a desktop app, or the AppUserModelID of a packaged one. It succeeds when the app is " +
    'not running.';
  static examples = [
    "<%= config.bin %> windows terminate-app 'C:\\Windows\\notepad.exe'",
    "<%= config.bin %> windows terminate-app 'Microsoft.WindowsCalculator_8wekyb3d8bbwe!App'",
  ];

  static args = {
    app: Args.string({
      description: "Executable path, packaged app's AppUserModelID, or app name",
      required: true,
    }),
  };

  static flags = {
    ...BaseCommand.baseFlags,
    id: Flags.string({ description: 'Windows instance ID. Defaults to the last created Windows instance.' }),
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(WindowsTerminateApp);
    this.setParsedFlags(flags);
    await this.withAuth(async () => {
      const { id, client } = await this.resolveWindowsClient(flags.id);
      await client.terminateApp(args.app);
      this.outputResult({ ok: true, instanceId: id, bundleId: args.app }, `Terminated ${args.app}`);
    });
  }
}
