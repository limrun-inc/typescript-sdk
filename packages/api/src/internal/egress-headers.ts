import { createHash } from 'crypto';
import type { MacosEgressHeaders, MacosEgressHeadersResult } from '../resources/macos-instances-helpers';
import { directInstanceErrorReason, directInstanceHttpError } from './direct-instance-errors';
import { nodeProxyTransport } from './proxy-transport';
import type { Fetch } from './builtin-types';
import { bearer, type TokenSource } from '../token-source';

/**
 * Replaces a running macOS instance's whole egress header set with `PUT /egress-headers`, whose
 * body names the values `headers` and the secret references `headersFromSecret`.
 */
export async function putEgressHeaders(
  apiUrl: string,
  token: string | TokenSource,
  set: MacosEgressHeaders,
  fetchImpl?: Fetch,
): Promise<MacosEgressHeadersResult> {
  const send: Fetch =
    fetchImpl ?? ((url, init) => nodeProxyTransport.fetch(url as string, init as never) as never);
  const response = (await send(`${apiUrl.replace(/\/+$/, '')}/egress-headers`, {
    method: 'PUT',
    headers: { Authorization: await bearer(token), 'Content-Type': 'application/json' },
    body: JSON.stringify({
      domains: set.domains,
      ...(set.values && { headers: set.values }),
      ...(set.fromSecret && { headersFromSecret: set.fromSecret }),
    }),
  })) as unknown as Response;
  if (!response.ok) {
    throw directInstanceHttpError(
      'Setting the egress headers',
      response.status,
      directInstanceErrorReason(await response.text()),
      response.headers,
    );
  }
  const applied = (await response.json()) as {
    domains?: string[];
    headers?: { [name: string]: string };
    headersFromSecret?: { [name: string]: string };
  };
  return {
    domains: applied.domains ?? [],
    values: applied.headers ?? {},
    fromSecret: applied.headersFromSecret ?? {},
  };
}

/** Waits between attempts; tests shorten them. The first set can take over a minute on its own. */
export const egressHeaderRetry = { delaysMs: [2_000, 4_000, 8_000, 16_000, 30_000] };

/**
 * Whether a failed set may pass when sent again: a network error, or a 5xx other than 503,
 * which means a secret can never be read. A 4xx is a refused set.
 */
export function isRetryableEgressHeadersError(err: unknown): boolean {
  const status = (err as { status?: unknown } | null)?.status;
  if (typeof status !== 'number') return true;
  return status >= 500 && status !== 503;
}

/** {@link putEgressHeaders}, retried with backoff while the failure may pass. */
export async function putEgressHeadersWithRetry(
  apiUrl: string,
  token: string | TokenSource,
  set: MacosEgressHeaders,
  onRetry: (message: string) => void,
  fetchImpl?: Fetch,
): Promise<MacosEgressHeadersResult> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await putEgressHeaders(apiUrl, token, set, fetchImpl);
    } catch (err) {
      const delay = egressHeaderRetry.delaysMs[attempt];
      if (delay === undefined || !isRetryableEgressHeadersError(err)) throw err;
      onRetry(
        `${err instanceof Error ? err.message : String(err)}; retrying in ${Math.round(delay / 1000)}s.`,
      );
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
}

/** The label that tells instances with different egress settings apart for reuseIfExists. */
export const EGRESS_HEADERS_LABEL = 'egress-headers';

/**
 * A digest of the set's domains, header names and secret references, for the reuse label.
 * Header values are left out: a reused instance is sent them again, and a digest of a short
 * value in a label the whole organization reads could be guessed back.
 */
export function egressHeadersLabelValue(set: MacosEgressHeaders): string {
  const lower = (names: string[]) => [...new Set(names.map((name) => name.toLowerCase()))].sort();
  // These keys are fixed: the Go SDK computes the same digest from them.
  const canonical = JSON.stringify({
    domains: lower(set.domains),
    headers: lower(Object.keys(set.values ?? {})),
    headersFromSecret: Object.entries(set.fromSecret ?? {})
      .map(([name, target]) => [name.toLowerCase(), target])
      .sort(([a], [b]) =>
        a! < b! ? -1
        : a! > b! ? 1
        : 0,
      ),
  });
  return createHash('sha256').update(canonical).digest('hex').slice(0, 16);
}
