// Entry point of the detached process captureTelemetryInBackground starts. It sends one prepared
// PostHog request and exits.
import { sendTelemetryRequest, TELEMETRY_REQUEST_ENV } from './telemetry-send';

try {
  void sendTelemetryRequest(JSON.parse(process.env[TELEMETRY_REQUEST_ENV] ?? ''));
} catch {
  // A malformed request is dropped; the command that spawned this process has already exited.
}
