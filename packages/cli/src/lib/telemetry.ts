import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { telemetryDisabledInConfig } from './config';
import { DEFAULT_POSTHOG_HOST, DEFAULT_POSTHOG_PROJECT_KEY } from './telemetry-config';
import { TELEMETRY_REQUEST_ENV, type TelemetryRequest } from './telemetry-send';

const CLI_VERSION = require('../../package.json').version as string;
const TELEMETRY_SCHEMA_VERSION = 1;
// Version 1 never recorded a user, so its ID may be linked to an account the file cannot name.
const INSTALLATION_FILE_VERSION = 2;

export type TelemetryEvent =
  | 'skills_install_started'
  | 'skills_install_succeeded'
  | 'skills_install_failed'
  | 'cli_auth_started'
  | 'cli_auth_failed'
  | 'cli_run_started'
  | 'cli_run_completed'
  | 'cli_run_failed'
  | 'cli_command_completed';

export type TelemetryProperty = string | number | boolean | string[];
export type TelemetryProperties = Record<string, TelemetryProperty | undefined>;
export type TelemetryCapture = (event: TelemetryEvent, properties?: TelemetryProperties) => void;

interface InstallationIdOptions {
  filePath?: string;
  uuid?: () => string;
}

interface CaptureOptions extends InstallationIdOptions {
  endpoint?: string;
  projectKey?: string;
  installationId?: string;
}

interface InstallationState {
  installationId: string;
  // Set once a login completes. Its events then count toward that user, and the installation ID
  // has been linked to them, so it is never sent to another login.
  userTid?: string;
}

const installationStateCache = new Map<string, InstallationState>();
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

function isTid(value: unknown): value is string {
  return typeof value === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(value);
}

function readInstallationState(filePath: string): InstallationState | undefined {
  const cached = installationStateCache.get(filePath);
  if (cached) {
    return cached;
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as {
      version?: unknown;
      installationId?: unknown;
      userTid?: unknown;
    };
    if (parsed.version === INSTALLATION_FILE_VERSION && isInstallationId(parsed.installationId)) {
      const state: InstallationState = {
        installationId: parsed.installationId,
        ...(isTid(parsed.userTid) ? { userTid: parsed.userTid } : {}),
      };
      installationStateCache.set(filePath, state);
      return state;
    }
  } catch {
    // Missing, unreadable, or malformed state is replaced best-effort by the caller.
  }
  return undefined;
}

function writeInstallationState(filePath: string, state: InstallationState): void {
  installationStateCache.set(filePath, state);
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true, mode: 0o700 });
    const temporaryPath = `${filePath}.${process.pid}.${randomUUID()}.tmp`;
    fs.writeFileSync(temporaryPath, JSON.stringify({ version: INSTALLATION_FILE_VERSION, ...state }), {
      mode: 0o600,
    });
    fs.renameSync(temporaryPath, filePath);
  } catch {
    // Telemetry state must never affect the CLI command.
  }
}

function getOrCreateInstallationState(options: InstallationIdOptions): InstallationState {
  const filePath = options.filePath ?? installationFilePath();
  const existing = readInstallationState(filePath);
  if (existing) {
    return existing;
  }
  const state = { installationId: (options.uuid ?? randomUUID)() };
  writeInstallationState(filePath, state);
  return state;
}

// Events count toward the user of the last completed login, and toward the installation before one.
export function telemetryDistinctId(options: InstallationIdOptions = {}): string {
  const state = getOrCreateInstallationState(options);
  return state.userTid ?? state.installationId;
}

// Returns the ID a login sends so the backend links the events made before it to the account.
// PostHog links an anonymous ID to one account only, so an ID that a login already used is not sent.
export function loginAnonymousId(options: InstallationIdOptions = {}): string | undefined {
  if (telemetryDisabled()) {
    return undefined;
  }
  const state = getOrCreateInstallationState(options);
  return state.userTid ? undefined : state.installationId;
}

// Records whose login just completed. That login has linked the installation ID to its account, so
// a login that names no user forgets the ID instead of leaving it to count toward someone else.
export function setTelemetryUser(userTid: string | undefined, options: InstallationIdOptions = {}): void {
  const filePath = options.filePath ?? installationFilePath();
  if (isTid(userTid)) {
    const installationId = readInstallationState(filePath)?.installationId ?? (options.uuid ?? randomUUID)();
    writeInstallationState(filePath, { installationId, userTid });
  } else {
    resetTelemetryIdentity({ filePath });
  }
}

// Forgets the user and the installation ID linked to them, as PostHog's reset() does, so later
// events are not counted toward an account that no longer uses this machine.
export function resetTelemetryIdentity(options: Pick<InstallationIdOptions, 'filePath'> = {}): void {
  const filePath = options.filePath ?? installationFilePath();
  installationStateCache.delete(filePath);
  try {
    fs.rmSync(filePath, { force: true });
  } catch {
    // Telemetry state must never affect the CLI command.
  }
}

/** True for an env var set to anything but empty, "0" or "false", as DO_NOT_TRACK and CI are read. */
export function envFlagSet(value: string | undefined): boolean {
  const normalized = value?.trim().toLowerCase();
  return Boolean(normalized && normalized !== '0' && normalized !== 'false');
}

/** True when an env var turns telemetry off, whatever `lim telemetry enable` saved. */
export function telemetryDisabledByEnv(env: NodeJS.ProcessEnv = process.env): boolean {
  // Any value of our own variable opts out, even 0. DO_NOT_TRACK is the cross-tool opt-out that many
  // developer tools honor, and there 0 allows tracking.
  return Boolean(env['LIM_DISABLE_TELEMETRY']) || envFlagSet(env['DO_NOT_TRACK']);
}

export function telemetryDisabled(): boolean {
  return telemetryDisabledByEnv() || telemetryDisabledInConfig();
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
      (typeof value === 'string' && looksSensitive(value)) ||
      (Array.isArray(value) && value.some(looksSensitive))
    ) {
      continue;
    }
    sanitized[key] = value;
  }
  return sanitized;
}

// Error codes and class names come from a fixed vocabulary, never from a message, so they are safe
// to send. Anything that does not look like one may carry a value and is reported as `unknown`.
const ERROR_CODE = /^[a-z][a-z0-9_]{1,47}$/;
const ERROR_CLASS = /^[A-Z][A-Za-z]{1,47}Error$/;

export function telemetryErrorCategory(error: unknown): string {
  if (!error || typeof error !== 'object') {
    return 'unknown';
  }
  // oclif's flag and argument parse failures carry the parse result.
  if ('parse' in error) return 'usage';
  const value = error as { name?: unknown; code?: unknown; status?: unknown };
  // Our own codes, such as `not_authenticated`, and the instance's, such as `no_focused_element`.
  if (typeof value.code === 'string' && ERROR_CODE.test(value.code)) return value.code;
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
  // this.error() raises an oclif CLIError: the command itself refused, as with a missing instance.
  if ('oclif' in error) return 'command';
  return typeof value.name === 'string' && ERROR_CLASS.test(value.name) ? value.name : 'unknown';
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
    distinctId = options.installationId ?? telemetryDistinctId(options);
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
    nodejs_version: process.version,
    os: process.platform,
    $process_person_profile: false,
    ...sanitized,
  };
  if (isTid(organizationTid)) {
    payloadProperties['$groups'] = { organization: organizationTid };
  }
  return {
    url: url.toString(),
    body: JSON.stringify({
      api_key: projectKey,
      event,
      // Each event has its own sender process, so events can arrive out of order.
      timestamp: new Date().toISOString(),
      properties: payloadProperties,
    }),
  };
}

/**
 * Sends the event from a detached child process, so the command exits without waiting for
 * PostHog. Agents run the CLI in tight loops, so even a fast send would add up.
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
      // Windows cannot delete a folder that a process runs in, so stay out of the user's.
      cwd: path.dirname(process.execPath),
      env: { ...process.env, [TELEMETRY_REQUEST_ENV]: JSON.stringify(request) },
    });
    child.on('error', () => {});
    child.unref();
  } catch {
    // Telemetry must never affect the CLI command.
  }
}
