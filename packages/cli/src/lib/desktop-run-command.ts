import { Flags } from '@oclif/core';
import { BaseCommand } from '../base-command';
import { streamBuildCommand } from './build-command-helpers';
import { desktopIdFlag, guestPaths, type DesktopPlatform } from './desktop-platform';
import { parseEnvEntries } from './env-entries';

const runHelp = {
  macos: {
    summary: 'Run a shell command inside a macOS instance',
    description:
      'Run a command line inside the macOS guest as its user, limrun, in its login session and with a login shell. Output streams as it arrives and the command exit code becomes this command exit code. Ctrl-C ends the remote command. The user can run sudo without a password.',
    examples: [
      '<%= config.bin %> macos run -- sw_vers',
      '<%= config.bin %> macos run --cwd Desktop -- ls -la',
      "<%= config.bin %> macos run --env NAME=value -- 'echo $NAME'",
      '<%= config.bin %> macos run -- open -a TextEdit',
      '<%= config.bin %> macos exec -- uname -a',
    ],
    cwd: 'Working directory, relative to the home directory or absolute. Default: home. Avoid Desktop, Documents and Downloads: macOS asks for permission to use them, and the command waits on that prompt.',
  },
  windows: {
    summary: 'Run a PowerShell command inside a Windows instance',
    description:
      'Run a command line in PowerShell inside the Windows guest as the logged-on user, with administrator rights. Output streams as it arrives and the command exit code becomes this command exit code; PowerShell exits with the exit code of the last native command it ran. Ctrl-C ends the remote command. The words after -- are joined with spaces into one command line, so pass it as one quoted argument to keep its own quotes.',
    examples: [
      '<%= config.bin %> windows run -- Get-ComputerInfo',
      "<%= config.bin %> windows run -- 'Get-Process | Sort-Object CPU -Descending | Select-Object -First 5'",
      "<%= config.bin %> windows run --cwd 'C:\\work\\app' -- dotnet build",
      "<%= config.bin %> windows run --env NAME=value -- 'Write-Output $env:NAME'",
      '<%= config.bin %> windows exec -- ipconfig /all',
    ],
    cwd: `Working directory, ${guestPaths.windows.form}. Default: ${guestPaths.windows.home}.`,
  },
} as const;

/** `lim <platform> run`: a command line run in the guest, its output streamed as it arrives. */
export function desktopRunCommand(platform: DesktopPlatform): typeof BaseCommand {
  const help = runHelp[platform];
  return class DesktopRun extends BaseCommand {
    static summary = help.summary;
    static description = help.description;
    static examples = [...help.examples];
    static aliases = [`${platform}:exec`];
    static strict = false;

    static flags = {
      ...BaseCommand.baseFlags,
      id: desktopIdFlag(platform),
      cwd: Flags.string({ description: help.cwd }),
      env: Flags.string({
        description: 'Environment variable in KEY=VALUE form, repeatable.',
        multiple: true,
      }),
      timeout: Flags.integer({
        description: 'Seconds before the remote command is stopped (1-21600). Default: 3600.',
        min: 1,
        max: 21600,
      }),
    };

    async run(): Promise<void> {
      const delimiter = this.argv.indexOf('--');
      if (delimiter < 0) {
        const example = platform === 'macos' ? 'sw_vers' : 'Get-Date';
        this.error(`Separate the remote command with --, for example: lim ${platform} run -- ${example}`);
      }
      const commandArgs = this.argv.slice(delimiter + 1);
      if (commandArgs.length === 0) {
        this.error('A command is required after `--`.');
      }
      const commandLine = this.commandLine(commandArgs);
      const { flags } = await this.parse(DesktopRun, this.argv.slice(0, delimiter));
      this.setParsedFlags(flags);
      const env = parseEnvEntries(flags.env ?? [], (message) => this.error(message));

      await this.withAuth(async () => {
        const { client } = await this.resolvePlatformClient(platform, flags.id);
        const proc = client.run(commandLine, {
          ...(flags.cwd && { cwd: flags.cwd }),
          ...(env && { env }),
          ...(flags.timeout !== undefined && { timeoutSeconds: flags.timeout }),
        });
        // Ctrl-C or a SIGTERM ends the remote command too; the stream then reports its exit.
        const interrupt = () => void proc.kill();
        process.once('SIGINT', interrupt);
        process.once('SIGTERM', interrupt);
        try {
          await streamBuildCommand(
            proc,
            undefined,
            (message, options) => this.error(message, options),
            'Command failed',
            this.isJsonEnabled() ? (result) => this.outputJson(result) : undefined,
          );
        } finally {
          process.off('SIGINT', interrupt);
          process.off('SIGTERM', interrupt);
        }
      });
    }

    /** One command line for the guest's shell from the words after `--`. */
    private commandLine(words: string[]): string {
      if (words.length === 1) return words[0]!;
      if (platform === 'macos') return words.map(quoteShellArgument).join(' ');
      // Quoting a word for PowerShell changes what it means, so several words only join with
      // spaces, and a word that would not survive that goes as one argument the user quoted.
      if (words.some((word) => word === '' || /[\s"']/.test(word))) {
        this.error(
          'An argument is empty or has spaces or quotes. Pass the whole command as one argument, for example: ' +
            `lim windows run -- 'Get-ChildItem "C:\\Program Files"'`,
        );
      }
      return words.join(' ');
    }
  };
}

function quoteShellArgument(value: string): string {
  return `'${value.split("'").join("'\"'\"'")}'`;
}
