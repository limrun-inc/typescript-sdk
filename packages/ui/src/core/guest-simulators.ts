import type { GuestSimulator } from './stream-types';
import { safeInvoke, withAuthenticationToken } from './stream-utils';

/** Options of {@link watchGuestSimulators}. */
export interface WatchGuestSimulatorsOptions {
  /** The macOS instance's `apiUrl`. */
  apiUrl: string;
  /** The macOS instance's token. Only a token with full control hears the list. */
  token: string;
  /** Fires with the simulators once the watch connects, and again whenever one boots or shuts down. */
  onChange: (simulators: GuestSimulator[]) => void;
  /** Fires when the watch stops for good: the instance is gone or refuses the token. */
  onError?: (error: Error) => void;
}

/**
 * A booted simulator inside a macOS instance, in the shape an iOS instance gives: mount
 * `RemoteControl` with `url`, `deviceModel` and the macOS instance's token, as for an iOS instance.
 */
export interface GuestSimulatorConnection {
  /** The simulator's stream, for `RemoteControl`'s `url`. */
  url: string;
  /** The simulator's API, as an iOS instance's `apiUrl`. */
  apiUrl: string;
  /** For `RemoteControl`'s `deviceModel`. */
  deviceModel?: 'iphone-se' | 'iphone-17e';
  /**
   * Whether `RemoteControl` has a frame of this device's shape. Without one, pass `showFrame={false}`,
   * since the default frame is an iPhone's.
   */
  framed: boolean;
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
const frameOf = (deviceType: string): Pick<GuestSimulatorConnection, 'deviceModel' | 'framed'> => {
  const type = deviceType.replace(/^com\.apple\.CoreSimulator\.SimDeviceType\./, '');
  if (/^iPhone-SE/.test(type)) return { deviceModel: 'iphone-se', framed: true };
  if (/^iPhone-1[67]e$/.test(type)) return { deviceModel: 'iphone-17e', framed: true };
  // The default frame is a 6.1-inch iPhone with a Dynamic Island, which these share.
  if (/^iPhone-(14-Pro|15|15-Pro|16|16-Pro|17|17-Pro)$/.test(type)) return { framed: true };
  return { framed: false };
};

/** Where `RemoteControl` streams a booted simulator from, and how it frames it. */
export const guestSimulatorConnection = (
  apiUrl: string,
  simulator: Pick<GuestSimulator, 'udid' | 'deviceType'>,
): GuestSimulatorConnection => {
  const simulatorApiUrl = `${trimmed(apiUrl)}/simulators/${encodeURIComponent(simulator.udid)}`;
  return {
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
        return fail(new Error('the token cannot see the simulators: it needs full control'));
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
      safeInvoke('onChange', options.onChange, message.simulators as GuestSimulator[]);
    });
    ws.addEventListener('close', (event) => {
      if (stopped || socket !== ws) return;
      socket = undefined;
      // The instance closes a socket whose token lacks control with a policy violation.
      if (event.code === 1008)
        return fail(new Error('the token cannot see the simulators: it needs full control'));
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
