import { Errors, Flags } from '@oclif/core';
import { BaseCommand } from '../../base-command';

export default class WindowsRun extends BaseCommand {
  static summary = 'Run a command line inside a Windows instance';
  static description =
    "Run a command line in the Windows guest as the logged-on user, with administrator rights, in the user's " +
    'profile folder and with no input. It runs in PowerShell, or in cmd with --shell cmd. The words after -- are ' +
    'joined with spaces into one command line, so pass it as one quoted argument to keep its own quotes. Output ' +
    'prints once the command ends, and the command exit code becomes this command exit code; PowerShell exits with ' +
    'the exit code of the last native command it ran. Ctrl-C stops waiting, but the command keeps running until it ' +
    'ends or reaches --timeout.';
  static examples = [
    '<%= config.bin %> windows run -- Get-ComputerInfo',
    "<%= config.bin %> windows run -- 'Get-Process | Sort-Object CPU -Descending | Select-Object -First 5'",
    "<%= config.bin %> windows run --shell cmd -- 'dir C:\\Users'",
    '<%= config.bin %> windows exec -- ipconfig /all',
  ];
  static aliases = ['windows:exec'];
  static strict = false;

  static flags = {
    ...BaseCommand.baseFlags,
    id: Flags.string({ description: 'Windows instance ID. Defaults to the last created Windows instance.' }),
    shell: Flags.string({
      description: 'Shell the command line runs in.',
      options: ['powershell', 'cmd'],
      default: 'powershell',
    }),
    timeout: Flags.integer({
      description:
        'Seconds before the instance stops the command (1-3540). A stopped command exits with 124. Default: 600.',
      min: 1,
      max: 3540,
    }),
  };

  async run(): Promise<void> {
    const delimiter = this.argv.indexOf('--');
    if (delimiter < 0) {
      this.error('Separate the remote command with --, for example: lim windows run -- Get-Date');
    }
    const commandArgs = this.argv.slice(delimiter + 1);
    if (commandArgs.length === 0) {
      this.error('A command is required after `--`.');
    }
    const { flags } = await this.parse(WindowsRun, this.argv.slice(0, delimiter));
    this.setParsedFlags(flags);

    await this.withAuth(async () => {
      const { client } = await this.resolveWindowsClient(flags.id);
      // One argument is the whole command line; several are quoted for the guest's shell, as
      // lim macos run quotes them, so an argument with spaces stays one argument.
      const commandLine =
        commandArgs.length === 1 ?
          commandArgs[0]!
        : commandArgs.map((arg) => quoteArgument(arg, flags.shell)).join(' ');
      const result = await client.exec(commandLine, {
        shell: flags.shell as 'powershell' | 'cmd',
        ...(flags.timeout !== undefined && { timeoutSeconds: flags.timeout }),
      });
      if (this.isJsonEnabled()) {
        this.outputJson(result);
      } else {
        process.stdout.write(result.stdout);
        process.stderr.write(result.stderr);
        if (result.truncated) process.stderr.write('\nThe output passed 4 MiB; the rest was dropped.\n');
      }
      if (result.exitCode === 0) return;
      // A Windows exit code has 32 bits but a process here exits with its low 8, so a failure whose low
      // byte is zero exits with 1 instead of reading as success.
      const exit = result.exitCode & 0xff || 1;
      if (this.isJsonEnabled()) Errors.exit(exit);
      this.error(`Command failed with exit code ${result.exitCode}.`, { exit });
    });
  }
}

// quoteArgument leaves a plain word as it is and quotes anything else for the shell: PowerShell
// takes single quotes, with a quote doubled inside them; cmd takes double quotes, likewise.
function quoteArgument(value: string, shell: string): string {
  if (/^[\w@%+=:,./\\-]+$/.test(value)) return value;
  return shell === 'cmd' ? `"${value.split('"').join('""')}"` : `'${value.split("'").join("''")}'`;
}
