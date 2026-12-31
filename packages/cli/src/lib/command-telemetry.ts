// Builds the cli_command_completed event that the oclif finally hook sends once per invocation.
import path from 'node:path';
import { detectAgent } from './agent';
import { envFlagSet, telemetryErrorCategory, type TelemetryProperties } from './telemetry';

export interface CompletedCommand {
  /** The matched command's ID, such as `ios:tap`; otherwise the first argument, a topic or `--version`. */
  id: string | undefined;
  /** The matched command's declared flags; undefined when no command matched. */
  commandFlags: Record<string, { char?: string; type?: string; aliases?: string[] }> | undefined;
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
  // An alias such as --cache-key counts as the flag it stands for.
  const declaredFlag = (name: string) =>
    Object.keys(flags).find((key) => key === name || flags[key]?.aliases?.includes(name));
  const names = new Set<string>();
  for (const token of argv) {
    if (token === '--') break;
    if (token.startsWith('--')) {
      const [name = ''] = token.slice(2).split('=');
      const flag = declaredFlag(name) ?? (name.startsWith('no-') ? declaredFlag(name.slice(3)) : undefined);
      if (flag) names.add(flag);
    } else if (token.startsWith('-')) {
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
  // bin/run.js turns the -1 of a killed remote process into 255 after this hook.
  if (exit === -1) return 255;
  return typeof exit === 'number' ? exit : 1;
}

// Agents run these in tight loops: looking an instance up, reading its screen or logs, touching and
// typing, and passing a command through. An event for every success would flood analytics.
const LOOPED_COMMAND = new RegExp(
  '^(?:android|chrome|gradle|ios|macos|windows|xcode|session):(?:' +
    [
      'get|list|ls|list-apps|lsof|info|status|tunnel:status|clipboard:get|permission:get',
      'screenshot|element-tree|find-element',
      'ax:.+|tap|tap-element|type|press-key|scroll|swipe|drag|perform',
      'app-logs?|console-logs?|syslog|logcat|logs',
      'adb-shell|simctl|xcrun|defaults|run',
    ].join('|') +
    ')$',
);

/** The share of a command's runs that send an event. Events carry it, so counts scale back up. */
function sampleRate(run: CompletedCommand, exitCode: number): number {
  // Bazel runs this one by itself, on every build.
  if (run.id === 'bazel:credentials:get') return 0;
  // Without a matched command this was a help or version screen, whatever its ID.
  const looped = run.commandFlags && LOOPED_COMMAND.test(run.id ?? '');
  return looped && exitCode === 0 ? 0.1 : 1;
}

// Error codes and class names come from a fixed vocabulary, never from a message, so they are safe
// to send. Anything that does not look like one may carry a value and is reported as `unknown`.
const ERROR_CODE = /^[a-z][a-z0-9_]{1,47}$/;
const ERROR_CLASS = /^[A-Z][A-Za-z]{1,47}Error$/;

function commandErrorCategory(error: Error): string {
  // oclif's flag and argument parse failures carry the parse result.
  if ('parse' in error) return 'usage';
  // Our own codes, such as `not_authenticated`, and the instance's, such as `no_focused_element`.
  const code = (error as { code?: unknown }).code;
  if (typeof code === 'string' && ERROR_CODE.test(code)) return code;
  const category = telemetryErrorCategory(error);
  if (category !== 'unknown') return category;
  // this.error() raises an oclif CLIError: the command itself refused, as with a missing instance.
  if ('oclif' in error) return 'command';
  return ERROR_CLASS.test(error.name) && error.name !== 'Error' ? error.name : 'unknown';
}

/** A short identifier such as `zsh` or `iTerm.app`, or undefined when the value could be anything. */
function plainToken(value: string | undefined): string | undefined {
  return value && /^[A-Za-z0-9._-]{1,32}$/.test(value) ? value : undefined;
}

function operationName(run: CompletedCommand): string {
  if (run.commandFlags && run.id) return run.id.replace(/:/g, ' ');
  // Without a matched command, oclif answered a flag such as --version, printed a topic's help, or
  // rejected an unknown command.
  if (run.error) return 'unknown';
  return run.id?.startsWith('--') ? run.id.slice(2) : 'help';
}

/** Properties of the cli_command_completed event; send it when `Math.random() < sample_rate`. */
export function commandTelemetryProperties(
  run: CompletedCommand,
): TelemetryProperties & { sample_rate: number } {
  const env = run.env ?? process.env;
  const exitCode = commandExitCode(run.error);
  return {
    operation: operationName(run),
    flags: usedFlagNames(run.argv, run.commandFlags),
    outcome: exitCode === 0 ? 'succeeded' : 'failed',
    exit_code: exitCode,
    error_category: run.error && exitCode !== 0 ? commandErrorCategory(run.error) : undefined,
    duration_ms: Math.round(run.durationMs),
    agent: detectAgent(env) ?? 'none',
    is_ci: envFlagSet(env['CI']),
    is_tty: run.stdoutIsTTY ?? Boolean(process.stdout.isTTY),
    // bin/run.js counts lim processes in LIM_DEPTH, so above 1 means another lim started this one.
    is_nested: Number(env['LIM_DEPTH']) > 1,
    arch: process.arch,
    shell: plainToken(env['SHELL'] && path.basename(env['SHELL'])),
    terminal: plainToken(env['TERM_PROGRAM']),
    sample_rate: sampleRate(run, exitCode),
  };
}
