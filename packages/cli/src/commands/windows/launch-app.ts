import { Args, Flags } from '@oclif/core';
import { BaseCommand } from '../../base-command';

export default class WindowsLaunchApp extends BaseCommand {
  static summary = 'Launch an app on a Windows instance';
  static description =
    'Launch an app in the Windows guest and bring it to the front where Windows allows it. Name it by an ' +
    "executable's path (C:\\Windows\\notepad.exe), a packaged app's AppUserModelID " +
    '(Microsoft.WindowsCalculator_8wekyb3d8bbwe!App) or its name (Notepad); `lim windows list-apps` lists them. ' +
    'Arguments and environment variables reach desktop apps only, and only when the app starts, so pass ' +
    '`--mode RelaunchIfRunning` to apply them to an app that already runs.';
  static examples = [
    "<%= config.bin %> windows launch-app 'C:\\Windows\\notepad.exe'",
    '<%= config.bin %> windows launch-app Notepad',
    "<%= config.bin %> windows launch-app 'Microsoft.WindowsCalculator_8wekyb3d8bbwe!App'",
    "<%= config.bin %> windows launch-app 'C:\\Tools\\app.exe' --env API_URL=https://example.com --arg --verbose",
    '<%= config.bin %> windows launch-app Notepad --mode RelaunchIfRunning',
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
    mode: Flags.string({
      description:
        'What to do when the app already runs: bring it to the front (ForegroundIfRunning) or stop and start it again (RelaunchIfRunning).',
      options: ['ForegroundIfRunning', 'RelaunchIfRunning'],
      default: 'ForegroundIfRunning',
    }),
    arg: Flags.string({
      description: 'A command-line argument for the app; repeat for more.',
      multiple: true,
      multipleNonGreedy: true,
    }),
    env: Flags.string({
      description: 'An environment variable for the app as KEY=VALUE; repeat for more.',
      multiple: true,
      multipleNonGreedy: true,
    }),
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(WindowsLaunchApp);
    this.setParsedFlags(flags);
    const env: Record<string, string> = {};
    for (const assignment of flags.env ?? []) {
      const equals = assignment.indexOf('=');
      if (equals <= 0) this.error(`--env takes KEY=VALUE, got ${assignment}`);
      env[assignment.slice(0, equals)] = assignment.slice(equals + 1);
    }
    await this.withAuth(async () => {
      const { client } = await this.resolveWindowsClient(flags.id);
      const result = await client.launchApp(args.app, {
        mode: flags.mode as 'ForegroundIfRunning' | 'RelaunchIfRunning',
        ...(flags.arg?.length && { arguments: flags.arg }),
        ...(flags.env?.length && { env }),
      });
      this.outputResult(
        result,
        result.launched ?
          `Launched ${result.bundleId} (pid ${result.pid})`
        : `${result.bundleId} was already running (pid ${result.pid}); brought it to the front`,
      );
    });
  }
}
