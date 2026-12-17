import type { GuestSimulator } from './stream-types';
import { safeInvoke, withAuthenticationToken } from './stream-utils';

/** A simulator as the instance reports it, before the fields `RemoteControl` needs. */
type ReportedSimulator = Pick<GuestSimulator, 'udid' | 'name' | 'deviceType' | 'runtime' | 'state'>;

/** Options of {@link watchGuestSimulators}. */
export interface WatchGuestSimulatorsOptions {
  /** The macOS instance's `apiUrl`. */
  apiUrl: string;
  /** The macOS instance's token. Only a token with full control hears the list; others wait silently. */
  token: string;
  /** Fires with the simulators once the watch connects, and again whenever one boots or shuts down. */
  onChange: (simulators: GuestSimulator[]) => void;
  /** Fires when the watch stops for good: the instance is gone or refuses the token. */
  onError?: (error: Error) => void;
}

const RECONNECT_DELAY_MS = 1_000;
const MAX_RECONNECT_DELAY_MS = 30_000;

const trimmed = (apiUrl: string) => apiUrl.replace(/\/+$/, '');

const asWebSocketUrl = (url: string) => {
  const parsed = new URL(url);
  parsed.protocol = parsed.protocol === 'http:' ? 'ws:' : 'wss:';
  return parsed.toString();
};

/** The simulator's frame, from the device types whose shape `RemoteControl` draws. */
const frameOf = (deviceType: string): Pick<GuestSimulator, 'deviceModel' | 'framed'> => {
  const type = deviceType.replace(/^com\.apple\.CoreSimulator\.SimDeviceType\./, '');
  if (/^iPhone-SE/.test(type)) return { deviceModel: 'iphone-se', framed: true };
  if (/^iPhone-1[67]e$/.test(type)) return { deviceModel: 'iphone-17e', framed: true };
  // The default frame is an iPhone with a Dynamic Island. These have the same shape, whatever their size.
  if (/^iPhone-(1[4-8]-Pro(-Max)?|1[5-7]|1[56]-Plus|Air)$/.test(type)) return { framed: true };
  // These have the iPad Pro's thin, even bezels and no home button. An iPad mini is narrower.
  if (/^iPad-(Pro-11-inch-M\d|Air-11-inch-M\d|A16|10th-generation)/.test(type)) {
    return { deviceModel: 'ipad', framed: true };
  }
  if (/^iPad-(Pro|Air)-13-inch-M\d/.test(type)) return { deviceModel: 'ipad-pro-13', framed: true };
  // Older Watches have thicker borders, and an Ultra has a case of its own.
  if (/^Apple-Watch-Series-1[0-2]-/.test(type)) return { deviceModel: 'watch', framed: true };
  return { framed: false };
};

/** The simulator as the instance reports it, with what `RemoteControl` needs to stream it. */
const withConnection = (apiUrl: string, simulator: ReportedSimulator): GuestSimulator => {
  const simulatorApiUrl = `${apiUrl}/simulators/${encodeURIComponent(simulator.udid)}`;
  return {
    ...simulator,
    url: asWebSocketUrl(`${simulatorApiUrl}/signaling`),
    apiUrl: simulatorApiUrl,
    ...frameOf(simulator.deviceType),
  };
};

/**
 * Follows the iOS simulators booted inside a macOS instance, apart from any stream, so a page can
 * list them while it shows something else. Reconnects after a drop. Returns a function that stops it.
 */
export const watchGuestSimulators = (options: WatchGuestSimulatorsOptions): (() => void) => {
  const apiUrl = trimmed(options.apiUrl);
  const listUrl = withAuthenticationToken(`${apiUrl}/simulators`, options.token);
  let stopped = false;
  let socket: WebSocket | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let delay = RECONNECT_DELAY_MS;

  const fail = (error: Error) => {
    if (stopped) return;
    stop();
    safeInvoke('onError', options.onError, error);
  };

  // The list over HTTP tells a gone instance or a refused token from a dropped connection.
  const probe = async () => {
    try {
      const response = await fetch(listUrl, { cache: 'no-store' });
      if (response.status === 404) return fail(new Error('the macOS instance is gone'));
      if (response.status === 401 || response.status === 403) {
        return fail(new Error(`the instance refused the token: HTTP ${response.status}`));
      }
    } catch {
      // A network drop: try the socket again.
    }
    if (stopped) return;
    timer = setTimeout(connect, delay);
    delay = Math.min(delay * 2, MAX_RECONNECT_DELAY_MS);
  };

  const connect = () => {
    if (stopped) return;
    const ws = new WebSocket(withAuthenticationToken(asWebSocketUrl(`${apiUrl}/signaling`), options.token));
    socket = ws;
    ws.addEventListener('message', (event) => {
      if (typeof event.data !== 'string') return;
      let message: { type?: unknown; simulators?: unknown };
      try {
        message = JSON.parse(event.data);
      } catch {
        return;
      }
      if (message.type !== 'simulatorsChanged' || !Array.isArray(message.simulators)) return;
      delay = RECONNECT_DELAY_MS;
      const simulators = (message.simulators as ReportedSimulator[]).map((sim) =>
        withConnection(apiUrl, sim),
      );
      safeInvoke('onChange', options.onChange, simulators);
    });
    ws.addEventListener('close', (event) => {
      if (stopped || socket !== ws) return;
      socket = undefined;
      // The instance closes a socket whose token it refuses with a policy violation.
      if (event.code === 1008) return fail(new Error('the instance refused the token'));
      void probe();
    });
  };

  const stop = () => {
    stopped = true;
    if (timer !== undefined) clearTimeout(timer);
    socket?.close();
    socket = undefined;
  };

  connect();
  return stop;
};
