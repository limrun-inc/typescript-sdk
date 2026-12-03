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
