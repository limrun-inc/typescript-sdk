import { execFileSync } from 'child_process';
import os from 'os';
import process from 'process';
import { AuthenticationError, PermissionDeniedError } from '@limrun/api';
import { writeConfig, CONFIG_KEYS } from './config';
import {
  captureTelemetry,
  loginAnonymousId,
  setTelemetryUser,
  telemetryErrorCategory,
  type TelemetryCapture,
} from './telemetry';

// The backend decides when a login link expires and answers 410 from then on. This longer limit
// only ends the wait when the backend cannot be reached.
const LOGIN_CALLBACK_TIMEOUT_MS = 60 * 60 * 1000;
const LOGIN_REQUEST_TIMEOUT_MS = 30 * 1000;

interface LoginOptions {
  apiEndpoint: string;
  consoleEndpoint: string;
  version: string;
  log?: (message: string) => void;
  configWriter?: typeof writeConfig;
  opener?: (url: string) => Promise<unknown> | unknown;
  fetcher?: typeof fetch;
  hostname?: string;
  timeoutMs?: number;
  anonymousId?: string;
  telemetry?: TelemetryCapture;
  telemetryUserWriter?: (userTid: string | undefined) => void;
}

interface CreateSessionResponse {
  sessionId: string;
  secret: string;
  phrase: string;
  verificationUrl: string;
  expiresAt: string;
  pollIntervalSeconds?: number;
}

interface CollectTokenResponse {
  apiKey?: string;
  organizationId?: string;
  userTid?: string;
  message?: string;
}

interface CollectedToken {
  apiKey: string;
  organizationId?: string;
  userTid?: string;
}

type LoginRuntimeOptions = Omit<LoginOptions, 'apiEndpoint' | 'consoleEndpoint' | 'version'>;

class RetryableLoginError extends Error {}
class LoginTimeoutError extends Error {}

export function isLoginRequiredError(err: unknown): boolean {
  if (err instanceof AuthenticationError) {
    return true;
  }
  if (!(err instanceof PermissionDeniedError)) {
    return false;
  }
  // A 403 may come without a body.
  const error = err.error as { message?: unknown } | undefined;
  return typeof error?.message === 'string' && error.message.startsWith('unauthenticated:');
}

async function openLoginUrl(url: string): Promise<void> {
  const importEsm = new Function('specifier', 'return import(specifier)') as (
    specifier: string,
  ) => Promise<typeof import('open')>;
  const { default: open } = await importEsm('open');
  await open(url);
}

export async function login(
  apiEndpoint: string,
  consoleEndpoint: string,
  version: string,
  options: LoginRuntimeOptions = {},
): Promise<void> {
  return loginWithOptions({ ...options, apiEndpoint, consoleEndpoint, version });
}

export async function loginWithOptions(options: LoginOptions): Promise<void> {
  const {
    apiEndpoint,
    consoleEndpoint,
    version,
    configWriter = writeConfig,
    telemetryUserWriter = setTelemetryUser,
    fetcher = fetch,
    hostname = computerName(),
    log = console.log,
  } = options;
  const telemetry = options.telemetry ?? captureTelemetry;
  const anonymousId = options.anonymousId ?? loginAnonymousId();

  try {
    await emitTelemetry(telemetry, 'cli_auth_started', { auth_method: 'browser' });
    const deadline = Date.now() + (options.timeoutMs ?? LOGIN_CALLBACK_TIMEOUT_MS);
    const session = await createSession(
      fetcher,
      apiEndpoint,
      consoleEndpoint,
      hostname,
      version,
      deadline,
      anonymousId,
    );
    log(`\nConfirm this phrase in your browser: ${session.phrase}`);
    log(`Opening this URL to log in: ${session.verificationUrl}\n\n`);

    try {
      await (options.opener ?? openLoginUrl)(session.verificationUrl);
    } catch {
      // The URL is already printed above, so a failed opener does not block login.
    }
    const validMinutes = Math.round((Date.parse(session.expiresAt) - Date.now()) / 60_000);
    log(
      validMinutes > 0 ?
        `Waiting for you to confirm in browser. The link works for ${validMinutes} minutes...`
      : 'Waiting for you to confirm in browser...',
    );

    const pollIntervalMs = Math.max(1, session.pollIntervalSeconds ?? 2) * 1000;
    for (;;) {
      if (Date.now() >= deadline) {
        throw loginTimeoutError();
      }

      let token: CollectedToken | null;
      try {
        token = await pollForToken(fetcher, apiEndpoint, session, deadline);
      } catch (err) {
        if (!(err instanceof RetryableLoginError) || Date.now() >= deadline) {
          throw err;
        }
        await sleep(Math.min(pollIntervalMs, Math.max(0, deadline - Date.now())));
        continue;
      }
      if (token) {
        // The backend linked the installation ID on approval, so it is recorded even if the key
        // cannot be saved.
        telemetryUserWriter(token.userTid);
        configWriter({ [CONFIG_KEYS.apiKey]: token.apiKey });
        return;
      }

      await sleep(Math.min(pollIntervalMs, Math.max(0, deadline - Date.now())));
    }
  } catch (err) {
    await emitTelemetry(telemetry, 'cli_auth_failed', {
      auth_method: 'browser',
      error_category: telemetryErrorCategory(err),
    });
    throw err;
  }
}

function computerName(): string {
  if (process.platform === 'darwin') {
    try {
      const name = execFileSync('scutil', ['--get', 'ComputerName'], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim();
      if (name) {
        return name;
      }
    } catch {
      // Fall through to generic OS names.
    }
  }
  if (process.platform === 'win32' && process.env['COMPUTERNAME']) {
    return process.env['COMPUTERNAME'];
  }
  return os.hostname();
}

async function createSession(
  fetcher: typeof fetch,
  apiEndpoint: string,
  consoleEndpoint: string,
  hostname: string,
  version: string,
  deadline: number,
  anonymousId?: string,
): Promise<CreateSessionResponse> {
  const response = await fetchWithDeadline(fetcher, new URL('/authn/cli/sessions', apiEndpoint), deadline, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ hostname, cliVersion: version, ...(anonymousId ? { anonymousId } : {}) }),
  });
  if (!response.ok) {
    throw new Error(`Failed to start CLI login session: ${await responseMessage(response)}`);
  }
  const session = (await response.json()) as CreateSessionResponse;
  if (!session.sessionId || !session.secret || !session.phrase) {
    throw new Error('Backend returned an invalid CLI login session.');
  }
  if (!session.verificationUrl) {
    const verificationUrl = new URL('/authn/cli', consoleEndpoint);
    verificationUrl.searchParams.set('session', session.sessionId);
    session.verificationUrl = verificationUrl.toString();
  }
  return session;
}

async function pollForToken(
  fetcher: typeof fetch,
  apiEndpoint: string,
  session: CreateSessionResponse,
  deadline: number,
): Promise<CollectedToken | null> {
  const url = new URL(`/authn/cli/sessions/${encodeURIComponent(session.sessionId)}/token`, apiEndpoint);
  url.searchParams.set('secret', session.secret);
  let response: Response;
  try {
    response = await fetchWithDeadline(fetcher, url, deadline);
  } catch (err) {
    if (err instanceof LoginTimeoutError && Date.now() >= deadline) {
      throw err;
    }
    throw new RetryableLoginError(
      `Failed while waiting for CLI login approval: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
  if (response.status === 202) {
    return null;
  }
  if (response.status === 410) {
    throw new Error('CLI login session expired. Run `lim login` again to retry.');
  }
  if (!response.ok) {
    const message = `Failed while waiting for CLI login approval: ${await responseMessage(response)}`;
    if (response.status === 408 || response.status === 429 || response.status >= 500) {
      throw new RetryableLoginError(message);
    }
    throw new Error(message);
  }
  const body = (await response.json()) as CollectTokenResponse;
  if (!body.apiKey) {
    throw new Error('Backend approved the CLI login session without returning an API key.');
  }
  return {
    apiKey: body.apiKey,
    ...(body.organizationId ? { organizationId: body.organizationId } : {}),
    ...(body.userTid ? { userTid: body.userTid } : {}),
  };
}

async function fetchWithDeadline(
  fetcher: typeof fetch,
  input: URL,
  deadline: number,
  init: RequestInit = {},
): Promise<Response> {
  const remaining = Math.min(deadline - Date.now(), LOGIN_REQUEST_TIMEOUT_MS);
  if (remaining <= 0) {
    throw loginTimeoutError();
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), remaining);
  try {
    return await fetcher(input, { ...init, signal: controller.signal });
  } catch (err) {
    if (controller.signal.aborted) {
      throw loginTimeoutError();
    }
    throw err;
  } finally {
    clearTimeout(timeout);
  }
}

function loginTimeoutError(): LoginTimeoutError {
  return new LoginTimeoutError(
    'Login timed out waiting for browser authorization. Run `lim login` again to retry.',
  );
}

export async function responseMessage(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { message?: string };
    return body.message || `${response.status} ${response.statusText}`;
  } catch {
    return `${response.status} ${response.statusText}`;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function emitTelemetry(
  telemetry: TelemetryCapture,
  event: Parameters<TelemetryCapture>[0],
  properties: Parameters<TelemetryCapture>[1],
): Promise<void> {
  try {
    await telemetry(event, properties);
  } catch {
    // Analytics must never change authentication behavior.
  }
}
