import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { detectAgent } from './agent';
import { DEFAULT_POSTHOG_HOST, DEFAULT_POSTHOG_PROJECT_KEY } from './telemetry-config';

const CLI_VERSION = require('../../package.json').version as string;
const TELEMETRY_SCHEMA_VERSION = 1;
const DEFAULT_SEND_TIMEOUT_MS = 750;
const INSTALLATION_FILE_VERSION = 1;

export type TelemetryEvent =
  | 'skills_install_started'
  | 'skills_install_succeeded'
  | 'skills_install_failed'
  | 'cli_auth_started'
  | 'cli_auth_failed'
  | 'cli_run_started'
  | 'cli_run_completed'
  | 'cli_run_failed'
  | 'instance_create_requested'
  | 'build_requested'
  | 'cli_command_completed';

export type TelemetryProperty = string | number | boolean;
export type TelemetryProperties = Record<string, TelemetryProperty | undefined>;
export type TelemetryCapture = (
  event: TelemetryEvent,
  properties?: TelemetryProperties,
) => Promise<boolean> | boolean;
export interface TelemetryIntent {
  event: Extract<TelemetryEvent, 'instance_create_requested' | 'build_requested'>;
  properties: TelemetryProperties;
}

interface InstallationIdOptions {
  filePath?: string;
  uuid?: () => string;
}

interface CaptureOptions extends InstallationIdOptions {
  endpoint?: string;
  projectKey?: string;
  fetcher?: typeof fetch;
  installationId?: string;
  timeoutMs?: number;
}

const installationIdCache = new Map<string, string>();
const blockedPropertyName =
  /(?:api.?key|token|secret|password|hostname|email|repo|path|directory|command|arguments?|url)/i;

function installationFilePath(): string {
  return path.join(os.homedir(), '.lim', 'telemetry.json');
}

function isInstallationId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
  );
}

export function getOrCreateInstallationId(options: InstallationIdOptions = {}): string {
  const filePath = options.filePath ?? installationFilePath();
  const cached = installationIdCache.get(filePath);
  if (cached) {
    return cached;
  }

  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as {
      version?: unknown;
      installationId?: unknown;
    };
    if (parsed.version === INSTALLATION_FILE_VERSION && isInstallationId(parsed.installationId)) {
      installationIdCache.set(filePath, parsed.installationId);
      return parsed.installationId;
    }
  } catch {
    // Missing, unreadable, or malformed state is replaced best-effort below.
  }

  const installationId = (options.uuid ?? randomUUID)();
  installationIdCache.set(filePath, installationId);
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true, mode: 0o700 });
    const temporaryPath = `${filePath}.${process.pid}.${randomUUID()}.tmp`;
    fs.writeFileSync(temporaryPath, JSON.stringify({ version: INSTALLATION_FILE_VERSION, installationId }), {
      mode: 0o600,
    });
    fs.renameSync(temporaryPath, filePath);
  } catch {
    // Telemetry state must never affect the CLI command.
  }
  return installationId;
}

export function telemetryDisabled(env: NodeJS.ProcessEnv = process.env): boolean {
  // DO_NOT_TRACK is the cross-tool opt-out (consoledonottrack.com); "0" and "false" mean tracking is allowed.
  const doNotTrack = env['DO_NOT_TRACK']?.trim().toLowerCase();
  return (
    Boolean(env['LIM_DISABLE_TELEMETRY']) ||
    Boolean(doNotTrack && doNotTrack !== '0' && doNotTrack !== 'false')
  );
}

export function getTelemetryInstallationId(): string | undefined {
  if (telemetryDisabled()) {
    return undefined;
  }
  return getOrCreateInstallationId();
}

function looksSensitive(value: string): boolean {
  return (
    value.length > 128 ||
    /^[a-z][a-z0-9+.-]*:\/\//i.test(value) ||
    /(?:^|[\\/])\.\.?[\\/]/.test(value) ||
    /^(?:[a-z]:[\\/]|\/|~[\\/])/i.test(value) ||
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
  );
}

export function sanitizeTelemetryProperties(
  properties: TelemetryProperties,
): Record<string, TelemetryProperty> {
  const sanitized: Record<string, TelemetryProperty> = {};
  for (const [key, value] of Object.entries(properties)) {
    if (
      value === undefined ||
      blockedPropertyName.test(key) ||
      (typeof value === 'number' && !Number.isFinite(value)) ||
      (typeof value === 'string' && looksSensitive(value))
    ) {
      continue;
    }
    sanitized[key] = value;
  }
  return sanitized;
}

export function telemetryErrorCategory(error: unknown): string {
  if (!error || typeof error !== 'object') {
    return 'unknown';
  }
  const value = error as { name?: unknown; code?: unknown; status?: unknown };
  if (value.name === 'AbortError' || value.name === 'TimeoutError') return 'timeout';
  if (value.code === 'EACCES' || value.code === 'EPERM') return 'permission';
  if (['ECONNREFUSED', 'ECONNRESET', 'ENETUNREACH', 'ENOTFOUND'].includes(String(value.code))) {
    return 'network';
  }
  if (value.status === 401 || value.status === 403) return 'authentication';
  if (value.status === 404) return 'not_found';
  if (value.status === 408) return 'timeout';
  if (value.status === 429) return 'rate_limited';
  if (typeof value.status === 'number' && value.status >= 400 && value.status < 500) return 'validation';
  if (typeof value.status === 'number' && value.status >= 500) return 'server';
  return 'unknown';
}

export function telemetryIntentForCommand(
  commandId: string,
  flags: Record<string, unknown>,
): TelemetryIntent | undefined {
  const [noun, verb] = commandId.split(/[: ]+/).filter(Boolean);
  if (noun && verb === 'create' && ['ios', 'android', 'xcode', 'gradle', 'macos'].includes(noun)) {
    const createKind =
      (noun === 'xcode' && flags['ios']) || (noun === 'ios' && flags['xcode']) ? 'ios_with_xcode' : noun;
    return {
      event: 'instance_create_requested',
      properties: {
        platform: noun,
        create_kind: createKind,
        region_selected: typeof flags['region'] === 'string',
        reuse_requested: Boolean(flags['reuse-if-exists']),
      },
    };
  }
  if (verb === 'build' && (noun === 'xcode' || noun === 'gradle')) {
    return {
      event: 'build_requested',
      properties: {
        build_system: noun,
        detached: Boolean(flags['detach']),
        explicit_target: typeof flags['id'] === 'string',
      },
    };
  }
  return undefined;
}

function captureUrl(endpoint: string): URL | undefined {
  try {
    const url = new URL(endpoint);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') {
      return undefined;
    }
    url.pathname = `${url.pathname.replace(/\/+$/, '')}/capture/`;
    url.search = '';
    url.hash = '';
    return url;
  } catch {
    return undefined;
  }
}

export interface TelemetryRequest {
  url: string;
  body: string;
}

/** The PostHog capture request for one event, or undefined when telemetry is off or unconfigured. */
export function buildTelemetryRequest(
  event: TelemetryEvent,
  properties: TelemetryProperties = {},
  options: CaptureOptions = {},
): TelemetryRequest | undefined {
  if (telemetryDisabled()) {
    return undefined;
  }

  const projectKey =
    options.projectKey ?? process.env['LIM_POSTHOG_PROJECT_KEY'] ?? DEFAULT_POSTHOG_PROJECT_KEY;
  const endpoint = options.endpoint ?? process.env['LIM_POSTHOG_HOST'] ?? DEFAULT_POSTHOG_HOST;
  const url = endpoint ? captureUrl(endpoint) : undefined;
  if (!projectKey || !url) {
    return undefined;
  }

  let distinctId: string;
  try {
    distinctId = options.installationId ?? getOrCreateInstallationId(options);
  } catch {
    return undefined;
  }

  const sanitized = sanitizeTelemetryProperties(properties);
  const organizationTid =
    typeof sanitized['organization_tid'] === 'string' ? sanitized['organization_tid'] : undefined;
  const payloadProperties: Record<string, unknown> = {
    distinct_id: distinctId,
    schema_version: TELEMETRY_SCHEMA_VERSION,
    source: 'cli',
    cli_version: CLI_VERSION,
    os: process.platform,
    $process_person_profile: false,
    ...sanitized,
  };
  if (organizationTid && /^[a-zA-Z0-9_-]{1,128}$/.test(organizationTid)) {
    payloadProperties['$groups'] = { organization: organizationTid };
  }
  return {
    url: url.toString(),
    body: JSON.stringify({ api_key: projectKey, event, properties: payloadProperties }),
  };
}

export async function sendTelemetryRequest(
  request: TelemetryRequest,
  options: Pick<CaptureOptions, 'fetcher' | 'timeoutMs'> = {},
): Promise<boolean> {
  const controller = new AbortController();
  const timeoutMs = Math.max(1, options.timeoutMs ?? DEFAULT_SEND_TIMEOUT_MS);
  let timeout: NodeJS.Timeout | undefined;
  try {
    const timeoutPromise = new Promise<never>((_, reject) => {
      timeout = setTimeout(() => {
        controller.abort();
        reject(new Error('telemetry send timed out'));
      }, timeoutMs);
      timeout.unref?.();
    });
    const response = await Promise.race([
      (options.fetcher ?? fetch)(request.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: request.body,
        signal: controller.signal,
      }),
      timeoutPromise,
    ]);
    return response.ok;
  } catch {
    return false;
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

export async function captureTelemetry(
  event: TelemetryEvent,
  properties: TelemetryProperties = {},
  options: CaptureOptions = {},
): Promise<boolean> {
  const request = buildTelemetryRequest(event, properties, options);
  return request ? sendTelemetryRequest(request, options) : false;
}

export const TELEMETRY_REQUEST_ENV = 'LIM_TELEMETRY_REQUEST';

/**
 * Sends the event from a detached child process, so the command exits without waiting for
 * PostHog. Agents run the CLI in tight loops, and a send takes a few hundred milliseconds.
 */
export function captureTelemetryInBackground(
  event: TelemetryEvent,
  properties: TelemetryProperties = {},
  spawner: typeof spawn = spawn,
): void {
  const request = buildTelemetryRequest(event, properties);
  if (!request) return;
  try {
    const child = spawner(process.execPath, [path.join(__dirname, 'telemetry-sender.js')], {
      detached: true,
      // Without it Windows opens a console window for every command.
      windowsHide: true,
      stdio: 'ignore',
      env: { ...process.env, [TELEMETRY_REQUEST_ENV]: JSON.stringify(request) },
    });
    child.on('error', () => {});
    child.unref();
  } catch {
    // Telemetry must never affect the CLI command.
  }
}

export interface CommandRun {
  /** oclif command ID such as `ios:tap`; undefined when no command matched. */
  commandId: string | undefined;
  /** The command's declared flags, used to keep flag names and drop anything else typed. */
  commandFlags: Record<string, { char?: string }> | undefined;
  argv: string[];
  error: Error | undefined;
  durationMs: number;
  env?: NodeJS.ProcessEnv;
  stdoutIsTTY?: boolean;
}

// Flag names only, never values: `--name=value` keeps `name`, and a token that is not a declared
// flag is dropped, since it may be a value that starts with a dash.
function usedFlagNames(argv: string[], flags: CommandRun['commandFlags']): string[] {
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
  return telemetryErrorCategory(error);
}

/** Properties of the cli_command_completed event sent once per CLI invocation. */
export function commandTelemetryProperties(run: CommandRun): TelemetryProperties {
  const env = run.env ?? process.env;
  const exitCode = commandExitCode(run.error);
  const ci = env['CI']?.trim().toLowerCase();
  return {
    operation: run.commandId ? run.commandId.replace(/:/g, ' ') : 'unknown',
    flags: usedFlagNames(run.argv, run.commandFlags).join(','),
    outcome: exitCode === 0 ? 'succeeded' : 'failed',
    exit_code: exitCode,
    error_category: exitCode === 0 || !run.error ? undefined : commandErrorCategory(run.error),
    duration_ms: Math.round(run.durationMs),
    agent: detectAgent(env) ?? 'none',
    is_ci: Boolean(ci && ci !== '0' && ci !== 'false'),
    is_tty: run.stdoutIsTTY ?? Boolean(process.stdout.isTTY),
    arch: process.arch,
    node_major: Number(process.versions.node.split('.')[0]),
  };
}
