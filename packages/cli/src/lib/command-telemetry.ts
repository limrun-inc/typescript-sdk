// Builds the cli_command_completed event that the oclif finally hook sends once per invocation.
import { detectAgent } from './agent';
import { envFlagSet, telemetryErrorCategory, type TelemetryProperties } from './telemetry';

export interface CompletedCommand {
  /** What oclif resolved the first argument to: a command ID such as `ios:tap`, a topic, or `--version`. */
  id: string | undefined;
  /** The matched command's declared flags; undefined when no command matched. */
  commandFlags: Record<string, { char?: string; type?: string }> | undefined;
  argv: string[];
  error: Error | undefined;
  durationMs: number;
  env?: NodeJS.ProcessEnv;
  stdoutIsTTY?: boolean;
}

// The finally hook gets raw argv, not oclif's parsed flags, so names are read from argv here.
// Flag names only, never values: `--name=value` keeps `name`, and a token that is not a declared
// flag is dropped, since it may be a value that starts with a dash.
function usedFlagNames(argv: string[], flags: CompletedCommand['commandFlags']): string[] {
  if (!flags) return [];
  const declared = (name: string) => Object.prototype.hasOwnProperty.call(flags, name);
  const names = new Set<string>();
  for (const token of argv) {
    if (token === '--') break;
    if (token.startsWith('--')) {
      const [name = ''] = token.slice(2).split('=');
      const flag = name.startsWith('no-') && !declared(name) ? name.slice(3) : name;
      if (declared(flag)) names.add(flag);
    } else if (/^-[a-zA-Z]+$/.test(token)) {
      for (const char of token.slice(1)) {
        const name = Object.keys(flags).find((key) => flags[key]?.char === char);
        if (!name) break;
        names.add(name);
        // oclif reads the rest of `-nfoo` as the value of a flag that takes one.
        if (flags[name]?.type !== 'boolean') break;
      }
    }
  }
  return [...names].sort();
}

function commandExitCode(error: Error | undefined): number {
  if (!error) return 0;
  const exit = (error as { oclif?: { exit?: unknown } }).oclif?.exit;
  return typeof exit === 'number' ? exit : 1;
}

function commandErrorCategory(error: Error): string {
  // oclif's flag and argument parse failures carry the parse result.
  if ('parse' in error) return 'usage';
  const category = telemetryErrorCategory(error);
  // this.error() raises an oclif CLIError: the command itself refused, as with a missing instance.
  if (category === 'unknown' && 'oclif' in error) return 'command';
  return category;
}

function operationName(run: CompletedCommand): string {
  if (run.commandFlags && run.id) return run.id.replace(/:/g, ' ');
  // Without a matched command, oclif answered a flag such as --version, printed a topic's help, or
  // rejected an unknown command.
  if (run.error) return 'unknown';
  return run.id?.startsWith('--') ? run.id.slice(2) : 'help';
}

/** Properties of the cli_command_completed event. */
export function commandTelemetryProperties(run: CompletedCommand): TelemetryProperties {
  const env = run.env ?? process.env;
  const exitCode = commandExitCode(run.error);
  return {
    operation: operationName(run),
    flags: usedFlagNames(run.argv, run.commandFlags).join(','),
    outcome: exitCode === 0 ? 'succeeded' : 'failed',
    exit_code: exitCode,
    error_category: run.error && exitCode !== 0 ? commandErrorCategory(run.error) : undefined,
    duration_ms: Math.round(run.durationMs),
    agent: detectAgent(env) ?? 'none',
    is_ci: envFlagSet(env['CI']),
    is_tty: run.stdoutIsTTY ?? Boolean(process.stdout.isTTY),
  };
}
