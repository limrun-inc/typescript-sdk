import { instanceToken } from '../instance-token';
import {
  openSignalingTransport,
  type ConnectionStateCallback,
  type SignalingMessage,
  type SignalingTransport,
} from '../internal/signaling-transport';
import { createDaemonLogger, type LogLevel } from './daemon-client-shared';
import { CommandError } from '../ios-client';

/** Where a desktop client connects: a running instance, or its API URL and a token for it. */
export type DesktopClientParams = {
  logLevel?: LogLevel;
  /** Application identifier sent before the SDK's own User-Agent on the instance's WebSockets, for example "my-app/1.0". */
  userAgent?: string;
} & (
  | { instance: { metadata: { id: string }; status: { apiUrl?: string; token?: string } } }
  | { apiUrl: string; token: string }
);

/** Sends a command on the signaling WebSocket and resolves with its reply, turned by `transform`. */
export type DesktopSend = <T = void>(
  type: string,
  fields?: Record<string, unknown>,
  transform?: (message: SignalingMessage) => T,
  timeoutMs?: number,
) => Promise<T>;

/** A point on the screen, in pixels of `screenshot()`, from the top-left corner. */
export interface DesktopPoint {
  x: number;
  y: number;
}

/**
 * How launchApp treats an app that already runs: `ForegroundIfRunning` brings it to the front,
 * `RelaunchIfRunning` stops it and starts it anew.
 */
export type DesktopLaunchMode = 'ForegroundIfRunning' | 'RelaunchIfRunning';

export interface DesktopLaunchAppOptions {
  /** Defaults to `ForegroundIfRunning`. */
  mode?: DesktopLaunchMode;
  /** Command-line arguments for the app. */
  arguments?: string[];
  /** Environment variables for the app. */
  env?: Record<string, string>;
}

export interface DesktopLaunchAppResult {
  bundleId: string;
  pid: number;
  /** False when the app already ran and was brought to the front. */
  launched: boolean;
}

// A first launch or a relaunch can take longer than the default, as on iOS.
const launchAppTimeoutMs = 90_000;

/**
 * Opens the signaling WebSocket of a macOS or Windows instance. Both daemons speak one protocol, so
 * `commands` holds the calls the two clients share; each client adds its platform's own.
 * `handleMessage` takes messages that are not replies, as the transport's option does.
 */
export async function connectDesktopClient(
  params: DesktopClientParams,
  logPrefix: string,
  handleMessage?: (message: SignalingMessage) => boolean,
) {
  let apiUrl: string;
  let token: string;
  if ('instance' in params) {
    if (!params.instance.status.apiUrl) {
      throw new Error('Instance not ready: apiUrl is not available');
    }
    apiUrl = params.instance.status.apiUrl;
    token = instanceToken(params.instance);
  } else {
    apiUrl = params.apiUrl;
    token = params.token;
  }
  apiUrl = apiUrl.replace(/\/+$/, '');
  const log = createDaemonLogger(logPrefix, params.logLevel ?? 'info');

  const transport = await openSignalingTransport({
    apiUrl,
    token,
    ...(params.userAgent ? { userAgent: params.userAgent } : {}),
    logger: {
      debug: (...args) => log('debug', args.map(String).join(' ')),
      info: (...args) => log('info', args.map(String).join(' ')),
      warn: (...args) => log('warn', args.map(String).join(' ')),
      error: (...args) => log('error', args.map(String).join(' ')),
    },
    // Failures carry a stable code beside their message, as iOS's do.
    replyError: (message) =>
      new CommandError(message.error!, (message['code'] as string | undefined) || undefined),
    ...(handleMessage && { handleMessage }),
  });
  const send: DesktopSend = <T>(
    type: string,
    fields: Record<string, unknown> = {},
    transform?: (message: SignalingMessage) => T,
    timeoutMs?: number,
  ): Promise<T> => transport.request<T>(type, fields, transform ?? ((() => undefined) as () => T), timeoutMs);

  return {
    apiUrl,
    token,
    userAgent: params.userAgent,
    log,
    transport,
    send,
    commands: desktopCommands(transport, send),
  };
}

function desktopCommands(transport: SignalingTransport, send: DesktopSend) {
  return {
    disconnect: () => transport.disconnect(),
    keepAlive: () => transport.keepAlive(),
    getConnectionState: () => transport.getConnectionState(),
    onConnectionStateChange: (callback: ConnectionStateCallback) =>
      transport.onConnectionStateChange(callback),

    screenshot(): Promise<Buffer> {
      return send('screenshot', {}, (msg) =>
        Buffer.from((msg['base64'] as string | undefined) ?? '', 'base64'),
      );
    },

    async tap(point: DesktopPoint, options?: { button?: 'left' | 'right' }) {
      await send('tap', { x: point.x, y: point.y, ...(options?.button && { button: options.button }) });
    },

    async typeText(text: string) {
      await send('typeText', { text });
    },

    async pressKey(key: string, modifiers?: string[]) {
      await send('pressKey', { key, ...(modifiers?.length && { modifiers }) });
    },

    async scroll({ dx, dy, at }: { dx?: number; dy?: number; at?: DesktopPoint }) {
      await send('scroll', { dx: dx ?? 0, dy: dy ?? 0, ...(at && { coordinate: [at.x, at.y] }) });
    },

    async drag(from: DesktopPoint, to: DesktopPoint, options?: { durationMs?: number }) {
      await send('drag', {
        fromX: from.x,
        fromY: from.y,
        toX: to.x,
        toY: to.y,
        ...(options?.durationMs !== undefined && { durationMs: options.durationMs }),
      });
    },

    listApps<App>(): Promise<App[]> {
      // The instance sends the list as JSON text, as limulator does.
      return send('listApps', {}, (msg): App[] => {
        const apps = typeof msg['apps'] === 'string' ? JSON.parse(msg['apps']) : msg['apps'];
        return Array.isArray(apps) ? apps : [];
      });
    },

    launchApp(app: string, options?: DesktopLaunchAppOptions): Promise<DesktopLaunchAppResult> {
      return send(
        'launchApp',
        {
          bundleId: app,
          ...(options?.mode !== undefined && { mode: options.mode }),
          ...(options?.arguments !== undefined && { args: options.arguments }),
          ...(options?.env !== undefined && { env: options.env }),
        },
        (msg) => ({
          bundleId: msg['bundleId'] ?? app,
          pid: msg['pid'],
          launched: msg['launched'] ?? false,
        }),
        launchAppTimeoutMs,
      );
    },

    async terminateApp(app: string) {
      await send('terminateApp', { bundleId: app });
    },
  };
}
