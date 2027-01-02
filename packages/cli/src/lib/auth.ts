import { execFileSync } from 'child_process';
import os from 'os';
import process from 'process';
import { AuthenticationError, PermissionDeniedError } from '@limrun/api';
import { clearApiKey } from './config';
import { createKey, signer, grantInit, storeSession } from './session';
import { publicKey, digest, isAccess, type Access, type SigningKey } from '@limrun/device-keys';
import { loopback } from './loopback';
import {
  captureTelemetryInBackground,
  loginAnonymousId,
  setTelemetryUser,
  telemetryErrorCategory,
  type TelemetryCapture,
} from './telemetry';

// The backend decides when a login link expires and answers 410 from then on. This longer limit
// only ends the wait when the backend cannot be reached.
const LOGIN_CALLBACK_TIMEOUT_MS = 60 * 60 * 1000;
const LOGIN_REQUEST_TIMEOUT_MS = 30 * 1000;

export interface LoginLink {
  url: string;
  phrase: string;
  expiresAt: string;
}

interface LoginOptions {
  apiEndpoint: string;
  consoleEndpoint: string;
  version: string;
  log?: (message: string) => void;
  /** Receives the link to approve instead of having it logged as text. */
  onLink?: (link: LoginLink) => void;
  sessionWriter?: (...args: Parameters<typeof storeSession>) => Promise<void> | void;
  localBrowser?: boolean;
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
  device_code?: string;
  phrase: string;
  verificationUrl: string;
  expiresAt: string;
  pollIntervalSeconds?: number;
}

type LoginRuntimeOptions = Omit<LoginOptions, 'apiEndpoint' | 'consoleEndpoint' | 'version'>;

class RetryableLoginError extends Error {}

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
    telemetryUserWriter = setTelemetryUser,
    fetcher = fetch,
    hostname = computerName(),
    log = console.log,
  } = options;
  const telemetry = options.telemetry ?? captureTelemetryInBackground;
  const anonymousId = options.anonymousId ?? loginAnonymousId();

  const endpoint = new URL(apiEndpoint);
  if (
    endpoint.protocol !== 'https:' &&
    !(endpoint.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(endpoint.hostname))
  ) {
    throw new Error('CLI sign-in requires HTTPS outside loopback.');
  }
  const ref = createKey(!options.sessionWriter && process.platform === 'darwin');
  const key = signer(ref);
  const local =
    options.localBrowser ??
    (!!process.stdin.isTTY &&
      !options.onLink &&
      !process.env['CI'] &&
      !process.env['SSH_CONNECTION'] &&
      (process.platform !== 'linux' || !!(process.env['DISPLAY'] || process.env['WAYLAND_DISPLAY'])));
  const listener = local ? await loopback().catch(() => undefined) : undefined;
  try {
    telemetry('cli_auth_started', { auth_method: 'browser' });
    const deadline = Date.now() + (options.timeoutMs ?? LOGIN_CALLBACK_TIMEOUT_MS);
    const session = await createSession(
      fetcher,
      apiEndpoint,
      consoleEndpoint,
      hostname,
      version,
      { dpop_jkt: await digest(JSON.stringify(publicKey(key))), ...listener?.request },
      anonymousId,
    );
    if (options.onLink) {
      options.onLink({
        url: session.verificationUrl,
        phrase: session.phrase,
        expiresAt: session.expiresAt,
      });
    } else {
      log(`\nConfirm this phrase in your browser: ${session.phrase}`);
      log(`Opening this URL to log in: ${session.verificationUrl}\n\n`);
    }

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

    const fields =
      listener ?
        await listener.wait(Math.min(deadline, Date.parse(session.expiresAt)))
      : { grant_type: 'urn:ietf:params:oauth:grant-type:device_code', device_code: session.device_code! };
    const pollIntervalMs = Math.max(1, session.pollIntervalSeconds ?? 2) * 1000;
    let lastError: RetryableLoginError | undefined;
    while (Date.now() < deadline) {
      try {
        const token = await pollForToken(fetcher, apiEndpoint, key, fields);
        if (token) {
          // The backend linked the installation ID on approval, so it is recorded even if the session
          // cannot be saved.
          telemetryUserWriter(token.userTid);
          await (options.sessionWriter ?? storeSession)(apiEndpoint, ref, token);
          if (!options.sessionWriter) clearApiKey();
          return;
        }
        lastError = undefined;
      } catch (err) {
        if (!(err instanceof RetryableLoginError)) {
          throw err;
        }
        // The server may have consumed a one-time code even if the response was lost.
        if (listener)
          throw new Error('Could not finish browser sign-in. Run lim login again for a new code.');
        lastError = err;
      }
      await sleep(pollIntervalMs);
    }
    throw (
      lastError ??
      new Error('Login timed out waiting for browser authorization. Run `lim login` again to retry.')
    );
  } catch (err) {
    telemetry('cli_auth_failed', {
      auth_method: 'browser',
      error_category: telemetryErrorCategory(err),
    });
    throw err;
  } finally {
    listener?.close();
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

// Reads the whole body before returning, so the time limit covers it and no poll leaves its
// connection open.
async function sendLoginRequest(fetcher: typeof fetch, url: URL, init: RequestInit = {}): Promise<Response> {
  const response = await fetcher(url, {
    ...init,
    redirect: 'error',
    signal: AbortSignal.timeout(LOGIN_REQUEST_TIMEOUT_MS),
  });
  const body = await response.text();
  return new Response(body || null, { status: response.status, statusText: response.statusText });
}

async function createSession(
  fetcher: typeof fetch,
  apiEndpoint: string,
  consoleEndpoint: string,
  hostname: string,
  version: string,
  device: Record<string, string>,
  anonymousId?: string,
): Promise<CreateSessionResponse> {
  let response: Response;
  try {
    response = await sendLoginRequest(fetcher, new URL('/authn/cli/sessions', apiEndpoint), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        hostname,
        cliVersion: version,
        device,
        ...(anonymousId ? { anonymousId } : {}),
      }),
    });
  } catch (err) {
    throw new Error(
      `Could not reach ${apiEndpoint} to start the login: ${
        err instanceof Error ? err.message : String(err)
      }`,
    );
  }
  if (!response.ok) {
    throw new Error(`Failed to start CLI login session: ${await responseMessage(response)}`);
  }
  const session = (await response.json()) as CreateSessionResponse;
  if (!session.sessionId || (!device['redirect_uri'] && !session.device_code) || !session.phrase) {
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
  key: SigningKey,
  fields: Record<string, string>,
): Promise<Access | null> {
  const url = new URL('/authn/session/token', apiEndpoint);
  const init = await grantInit(key, url, fields);
  let response: Response;
  try {
    response = await sendLoginRequest(fetcher, url, init);
  } catch (err) {
    throw new RetryableLoginError(
      `Failed while waiting for CLI login approval: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
  if (response.status === 400) {
    const body = (await response.json()) as { error: string };
    if (body.error === 'authorization_pending' && fields['device_code']) return null;
    throw new Error('Login rejected or expired. Run lim login again.');
  }
  if (response.status === 202 && fields['device_code']) {
    return null;
  }
  if (response.status === 410) {
    throw new Error('This login link expired or was already used. Run `lim login` again to retry.');
  }
  if (!response.ok) {
    const message = `Failed while waiting for CLI login approval: ${await responseMessage(response)}`;
    if (response.status === 408 || response.status === 429 || response.status >= 500) {
      throw new RetryableLoginError(message);
    }
    throw new Error(message);
  }
  const body = (await response.json()) as Access;
  if (!isAccess(body) || !body.refresh_token) throw new Error('Invalid login response.');
  return body;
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
