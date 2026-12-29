import type { Fetch } from './builtin-types';
import { nodeProxyTransport } from './proxy-transport';
import { bearer, type TokenSource } from '../token-source';

/** A fetch that sends the current instance token, so an event stream reconnects with a valid one. */
export function authorizedFetch(token: string | TokenSource): Fetch {
  return async (input, init) => {
    const headers = { ...init?.headers, Authorization: await bearer(token) };
    return nodeProxyTransport.fetch(input, { ...init, headers });
  };
}

/**
 * Wraps a fetch for use with eventsource-client, which swallows a REJECTED
 * fetch (connection refused, instance gone) into a silent reconnect loop
 * without ever calling onDisconnect. The wrapper reports the rejection so the
 * caller can settle its promise instead of hanging while the client
 * reconnect-loops. exec-client has the same latent hazard and should adopt
 * this when touched next.
 */
export function sseFetch(fetchImpl: Fetch, onRejected: (err: unknown) => void): Fetch {
  return async (input, init) => {
    try {
      return await fetchImpl(input, init);
    } catch (err) {
      onRejected(err);
      throw err;
    }
  };
}

/**
 * Whether an SSE response refuses the stream for good: a 204, which makes the EventSource close
 * without reporting it, or a client error other than 408 and 429, which retrying cannot fix.
 */
export function refusesStream(status: number): boolean {
  return status === 204 || (status >= 400 && status < 500 && status !== 408 && status !== 429);
}
