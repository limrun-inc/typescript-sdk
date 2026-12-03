import { createHash } from 'node:crypto';
import type { MacosClient, MacosEgressHeaders, MacosEgressHeadersResult } from '@limrun/api';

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

/** Sends the egress header set, retrying with backoff while the failure may pass. */
export async function setEgressHeadersWithRetry(
  guest: Pick<MacosClient, 'setEgressHeaders'>,
  set: MacosEgressHeaders,
  onRetry: (message: string) => void,
): Promise<MacosEgressHeadersResult> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await guest.setEgressHeaders(set);
    } catch (err) {
      const delay = egressHeaderRetry.delaysMs[attempt];
      if (delay === undefined || !isRetryableEgressHeadersError(err)) throw err;
      onRetry(
        `Setting the egress headers failed (${err instanceof Error ? err.message : String(err)}); ` +
          `retrying in ${Math.round(delay / 1000)}s.`,
      );
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
}

/** The label that tells instances with different egress settings apart for --reuse-if-exists. */
export const EGRESS_HEADERS_LABEL = 'egress-headers';

/**
 * A digest of the egress set's domains, header names and secret references, for the reuse
 * label. Header values are left out: a reused instance is sent them again, and a digest of
 * a short value in a label the whole organization reads could be guessed back.
 */
export function egressHeadersLabelValue(set: MacosEgressHeaders): string {
  const lower = (names: string[]) => [...new Set(names.map((name) => name.toLowerCase()))].sort();
  const canonical = JSON.stringify({
    domains: lower(set.domains),
    headers: lower(Object.keys(set.headers ?? {})),
    headersFromSecret: Object.entries(set.headersFromSecret ?? {})
      .map(([name, target]) => [name.toLowerCase(), target])
      .sort(([a], [b]) =>
        a! < b! ? -1
        : a! > b! ? 1
        : 0,
      ),
  });
  return createHash('sha256').update(canonical).digest('hex').slice(0, 16);
}
