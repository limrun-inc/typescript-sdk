import { LimrunError } from '../core/error';
import { nodeProxyTransport } from './proxy-transport';
import { bearer, type TokenSource } from '../token-source';

/** Where an instance's runtime answers, and the token it accepts. */
export type InstanceAddress = {
  /** The instance's status.apiUrl. */
  apiUrl: string;
  /** The instance token. */
  token: string | TokenSource;
};

/**
 * The instance answered 404 to a request to profile an app: its runtime
 * predates it, or the instance no longer exists.
 */
export class AppProfilingUnavailableError extends LimrunError {
  constructor() {
    super(
      'This instance cannot profile apps this way: its runtime predates it, or the instance no longer exists.',
    );
    this.name = 'AppProfilingUnavailableError';
  }
}

/**
 * Asks an instance to profile a running app and hands its answer to `read`. The instance gives up
 * after `serverSeconds`; the extra ten seconds let its own answer arrive before this side does.
 */
export async function profileApp<T>(
  address: InstanceAddress,
  operation: string,
  path: string,
  body: object,
  serverSeconds: number,
  read: (response: Response) => Promise<T>,
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), (serverSeconds + 10) * 1000);
  try {
    const response = await nodeProxyTransport.fetch(`${address.apiUrl}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: await bearer(address.token),
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    } as any);
    if (response.status === 404) {
      throw new AppProfilingUnavailableError();
    }
    if (!response.ok) {
      const text = await response.text();
      // The instance answers JSON with a message; a proxy in between may answer anything.
      let message: string | undefined;
      try {
        message = (JSON.parse(text) as { message?: string }).message;
      } catch {}
      message ||= `${operation} failed: ${response.status} ${text.trim().slice(0, 200)}`.trim();
      throw Object.assign(new Error(message), { status: response.status, body: text });
    }
    return await read(response as unknown as Response);
  } catch (err) {
    if (controller.signal.aborted) {
      throw new Error(`${operation} got no answer from the instance within ${serverSeconds + 10} seconds`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}
