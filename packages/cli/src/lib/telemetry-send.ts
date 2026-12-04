// The POST half of telemetry, kept free of imports because the detached sender loads it on every
// command and nothing else.
export interface TelemetryRequest {
  url: string;
  body: string;
}

export const TELEMETRY_REQUEST_ENV = 'LIM_TELEMETRY_REQUEST';

// The detached sender has no one waiting on it, so it can outlast a slow PostHog response; the
// limit still bounds how long each sender process stays alive.
const SEND_TIMEOUT_MS = 3000;

export async function sendTelemetryRequest(
  request: TelemetryRequest,
  options: { fetcher?: typeof fetch; timeoutMs?: number } = {},
): Promise<boolean> {
  try {
    const response = await (options.fetcher ?? fetch)(request.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: request.body,
      signal: AbortSignal.timeout(options.timeoutMs ?? SEND_TIMEOUT_MS),
    });
    return response.ok;
  } catch {
    return false;
  }
}
