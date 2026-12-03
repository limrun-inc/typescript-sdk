// Builds the cli_command_completed event that the oclif finally hook sends once per invocation.
import { detectAgent } from './agent';
import { envFlagSet, telemetryErrorCategory, type TelemetryProperties } from './telemetry';

export interface CompletedCommand {
  /** oclif command ID such as `ios:tap`; undefined for help screens and unknown commands. */
  commandId: string | undefined;
  /** The command's declared flags, used to keep flag names and drop anything else typed. */
  commandFlags: Record<string, { char?: string }> | undefined;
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
  const names = new Set<string>();
  for (const token of argv) {
    if (token === '--') break;
    if (token.startsWith('--')) {
      const name = token.slice(2).split('=')[0]!;
      const declared: string = name.startsWith('no-') && !(name in flags) ? name.slice(3) : name;
      if (declared in flags) names.add(declared);
    } else if (/^-[a-zA-Z]+$/.test(token)) {
      for (const char of token.slice(1)) {
        const name = Object.keys(flags).find((key) => flags[key]?.char === char);
        if (name) names.add(name);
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
  if (run.commandId) return run.commandId.replace(/:/g, ' ');
  // Without a matched command, oclif either printed help or rejected an unknown command.
  return run.error ? 'unknown' : 'help';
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
