// Entry point of the detached process captureTelemetryInBackground starts. It sends one prepared
// PostHog request and exits; nobody waits for it, so it gets a longer timeout than the CLI could.
import { sendTelemetryRequest, TELEMETRY_REQUEST_ENV, type TelemetryRequest } from './telemetry';

const SEND_TIMEOUT_MS = 3000;

function readRequest(): TelemetryRequest | undefined {
  try {
    const parsed = JSON.parse(process.env[TELEMETRY_REQUEST_ENV] ?? '') as Partial<TelemetryRequest>;
    if (typeof parsed.url === 'string' && typeof parsed.body === 'string') {
      return { url: parsed.url, body: parsed.body };
    }
  } catch {
    // A malformed request is dropped; the command that spawned this process has already exited.
  }
  return undefined;
}

const request = readRequest();
if (request) {
  void sendTelemetryRequest(request, { timeoutMs: SEND_TIMEOUT_MS });
}
