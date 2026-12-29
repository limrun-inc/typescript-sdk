import nodePath from 'path';
import { WebSocket } from 'ws';

import { nodeProxyTransport } from '../internal/proxy-transport';
import { type ConnectionState, type ConnectionStateCallback } from '../internal/signaling-transport';
import { type LogLevel } from './daemon-client-shared';
import { connectDesktopClient, type DesktopPoint } from './desktop-client-shared';
import { desktopFilesApi, type DesktopFileEntry } from './desktop-guest-api';
import { type PullResult } from '../internal/file-transfer';
import {
  desktopRecording,
  type DesktopRecordingDestination,
  type DesktopRecordingOptions,
} from './desktop-recording';
import { ChromeInstances, type ChromeInstance } from './chrome-instances';
import { APIPromise } from '../core/api-promise';
import { RequestOptions } from '../internal/request-options';
import { path } from '../internal/utils/path';
import { type SessionArtifact, type SessionArtifactKind, type SessionLogLine } from './session-artifacts';
import {
  destinationTunnelDialOptions,
  startDestinationTcpTunnel,
  type DestinationTcpTunnel,
  type DestinationTunnelStartOptions,
} from '../destination-tunnel-dialer';
import {
  getDestinationTunnelStatus,
  stopDestinationTunnel,
  type DestinationTunnelStatus,
} from '../internal/destination-tunnel-management';
import { requestBlockedDomains } from '../internal/blocked-domains';
import { deriveDestinationTunnelURL } from '../internal/destination-tunnel-url';
import { persistFields, type PersistOption } from '../internal/persist-option';
import { streamSessionEntries } from '../internal/session-stream';
import {
  followInspectionEvents,
  type DestinationTunnelInspectionErrorCallback,
  type DestinationTunnelInspectionEventCallback,
} from '../destination-tunnel-inspection';

export type ChromeCreateClientParams = { logLevel?: LogLevel } & (
  | { instance: ChromeInstance }
  | { apiUrl: string; token: string }
);

/** A point on the screen, in pixels of {@link ChromeClient.screenshot}, from the top-left corner. */
export type ChromePoint = DesktopPoint;

/**
 * Modifier keys held while a key is pressed. `meta` sends Control, which the browser takes its
 * shortcuts with on Linux, as Command does on a Mac.
 */
export type ChromeModifier = 'shift' | 'control' | 'alt' | 'meta';

/**
 * Options of {@link ChromeClient.startRecording}. `persist` uploads the recording to Limrun's bucket
 * when it stops, or when the instance is deleted while it runs; list it with
 * `chromeInstances.listRecordings`.
 */
export type ChromeRecordingOptions = Pick<DesktopRecordingOptions, 'recordingId' | 'quality' | 'persist'>;

/** Where a stopped recording goes, besides the instance's own download URL. */
export type ChromeRecordingDestination = DesktopRecordingDestination;

/** One entry of {@link ChromeClient.listFiles}. */
export type ChromeFileEntry = DesktopFileEntry;

/**
 * Options of {@link ChromeClient.startTunnel}, as on iOS, Android and macOS: inspection is on and
 * bodies are off unless `inspection` says otherwise.
 */
export type ChromeTunnelOptions = DestinationTunnelStartOptions;

/**
 * The folder the browser shares with the client's file methods. Relative paths start here, and
 * absolute ones must lie inside it.
 */
export const chromeFilesFolder = '/var/lib/limchrome/files';

/** Options of {@link ChromeClient.startNetworkCapture}. */
export interface ChromeNetworkCaptureOptions {
  /**
   * Upload the capture as a HAR, a `networkLog` session artifact, when it stops; list it with
   * `chromeInstances.listNetworkLogs`.
   */
  persist?: PersistOption;
  /**
   * The most bytes of each request and response body to keep, up to 64 MiB. Without it, the capture
   * keeps no bodies. The browser hands a response body over whole, so one larger than this on the
   * wire is left out and marked truncated.
   */
  bodyLimit?: number;
}

// A stop answers once the capture is uploaded, which grows with its length.
const captureStopTimeoutMs = 300_000;

/** Options of {@link ChromeClient.openUrl}. */
export interface ChromeOpenUrlOptions {
  /** How long to wait for the browser to take the URL. Defaults to 30 seconds. */
  timeoutMs?: number;
}

/**
 * ChromeClient drives the screen of a running Chrome instance with the mouse and keyboard, records
 * it, opens URLs in the browser's tab, and moves files in and out of the folder the browser
 * shares. Scripts that need more of the browser connect a Chrome
 * DevTools Protocol client to `<apiUrl>/cdp` instead.
 *
 * Screen commands go over the instance's signaling WebSocket, as on macOS and Windows, which the
 * client opens when it is created and keeps open, reconnecting when it drops. Call
 * {@link disconnect} when done.
 */
export interface ChromeClient {
  /** Close the signaling WebSocket. Pending commands fail. */
  disconnect(): void;

  /** Send an application-level keepAlive message on the signaling WebSocket. */
  keepAlive(): void;

  /** The signaling WebSocket's connection state. */
  getConnectionState(): ConnectionState;

  /** Register a callback for connection state changes. Returns a function that unregisters it. */
  onConnectionStateChange(callback: ConnectionStateCallback): () => void;

  /** A JPEG of the screen. Its pixels are the coordinates the input methods take. */
  screenshot(): Promise<Buffer>;

  /** Click at a point. */
  tap(point: ChromePoint, options?: { button?: 'left' | 'right' }): Promise<void>;

  /** Type text with key presses on the US layout. Text with any other character is refused whole. */
  typeText(text: string): Promise<void>;

  /**
   * Press one key, such as `enter`, `tab`, `escape`, `up`, `f5`, `forwarddelete` or `a`, while
   * holding the given modifiers.
   */
  pressKey(key: string, modifiers?: ChromeModifier[]): Promise<void>;

  /**
   * Scroll by `dy` (positive scrolls down) and `dx` (positive scrolls right) pixels over the point,
   * or wherever the pointer is when none is given. The browser scrolls in 50-pixel wheel notches.
   */
  scroll(options: { dx?: number; dy?: number; at?: ChromePoint }): Promise<void>;

  /** Press at `from`, move to `to` over `durationMs`, and release. */
  drag(from: ChromePoint, to: ChromePoint, options?: { durationMs?: number }): Promise<void>;

  /**
   * Start recording the screen and return the recording's ID. One recording runs at a time; start
   * fails while another is active or finishing.
   */
  startRecording(options?: ChromeRecordingOptions): Promise<string>;

  /**
   * Stop a recording, or the latest active one when `recordingId` is omitted, and return its
   * download URL, which takes the instance token and lasts while the instance runs.
   */
  stopRecording(recordingId?: string, saveTo?: ChromeRecordingDestination): Promise<string>;

  /** Open a URL in the browser's first tab, as {@link openChromeUrl} does. */
  openUrl(url: string, options?: ChromeOpenUrlOptions): Promise<void>;

  /**
   * Upload a local file to the browser's folder, {@link chromeFilesFolder}, such as
   * `uploads/report.pdf`. Parent folders are created and a file already there is replaced. Resolves
   * with the absolute path, which a page's file input takes through DevTools'
   * `DOM.setFileInputFiles`. Playwright's `setInputFiles` needs no upload for files under 50 MB.
   */
  pushFile(localPath: string, remotePath: string): Promise<string>;

  /**
   * Download a file or folder from the browser's folder to `localPath`; a folder is unpacked there,
   * merging with what is already there. When `localPath` is an existing folder, the file or folder
   * lands inside it under the remote's name. Defaults to the remote's name in the current
   * directory. The browser saves its downloads in `downloads`.
   */
  pull(remotePath: string, localPath?: string): Promise<PullResult>;

  /** List a folder inside the browser's folder, the folder itself when `path` is omitted. */
  listFiles(path?: string): Promise<ChromeFileEntry[]>;

  /** Delete a file, or a folder with everything in it. `uploads` and `downloads` stay. */
  deleteFile(path: string): Promise<void>;

  /**
   * Start capturing the browser's console, the app log of the other platforms: what every page,
   * frame and worker logs, their uncaught errors, and what the browser itself reports, such as a
   * blocked request. Resolves with the capture's ID once the open pages report to it, with the
   * console lines they kept. One capture runs at a time. Pages can notice a capture, so the browser
   * runs without one until a client starts it. `persist` uploads it as an `appLog` session
   * artifact when it stops; list it with `chromeInstances.listAppLogs`.
   */
  startAppLogCapture(options?: { persist?: PersistOption }): Promise<string>;

  /** Stop the console capture, and upload it when it was started with `persist`. */
  stopAppLogCapture(): Promise<void>;

  /**
   * Follow the console capture's lines: the last 1000 first, then `onReplayed`, then new lines as
   * they come. A reconnect resumes where the stream broke. Returns a function that closes it.
   */
  streamAppLogCapture(handlers: {
    onLine: (line: SessionLogLine) => void;
    onReplayed?: () => void;
    onError?: (error: Error) => void;
  }): () => void;

  /**
   * Start capturing the browser's network: every request of every page, frame and worker as a HAR
   * entry, read from the browser itself, so HTTPS needs no certificate. Resolves with the capture's
   * ID once the open pages report to it. One capture runs at a time, and pages can notice it, as
   * with {@link startAppLogCapture}.
   */
  startNetworkCapture(options?: ChromeNetworkCaptureOptions): Promise<string>;

  /** Stop the network capture, and upload it when it was started with `persist`. */
  stopNetworkCapture(): Promise<void>;

  /**
   * Follow the running network capture's events, as a tunnel's inspection stream carries them:
   * body chunks, then each request's HAR entry. `DestinationTunnelHARAssembler` joins them into
   * entries. The stream ends when the capture stops; close it then with the returned function.
   */
  streamNetworkCapture(handlers: {
    onEvent: DestinationTunnelInspectionEventCallback;
    onError?: DestinationTunnelInspectionErrorCallback;
  }): () => void;

  /**
   * Replace the names the browser cannot reach, for pages and everything they load, and return the
   * list in force. Each entry is an exact name, or a `*.` wildcard that covers every subdomain but
   * not the name itself: blocking a whole site takes both `example.com` and `*.example.com`. An
   * empty list unblocks everything. A page load of a blocked name fails with
   * `net::ERR_BLOCKED_BY_ADMINISTRATOR`. Connections the browser already holds stay open.
   */
  setBlockedDomains(domains: string[]): Promise<string[]>;

  /** The names the browser cannot reach. */
  getBlockedDomains(): Promise<string[]>;

  /**
   * Let the browser reach destinations on this machine through a destination tunnel.
   * `localhost:port` selectors are reached at that address in the browser; domain and `IPv4:port`
   * selectors are dialed from this machine when the browser requests them. One tunnel serves an
   * instance at a time, and an instance on a proxy takes none. Connections the browser opened
   * before the tunnel started keep their route until they close.
   */
  startTunnel(options: ChromeTunnelOptions): Promise<DestinationTcpTunnel>;

  /** The instance's tunnel, if one is active. */
  getTunnelStatus(): Promise<DestinationTunnelStatus>;

  /** Stop the tunnel with this ID; another tunnel that replaced it keeps running. */
  stopTunnel(tunnelId: string): Promise<void>;
}

declare module './chrome-instances' {
  interface ChromeInstances {
    /** Create a client that drives the screen of a running Chrome instance. */
    createClient(params: ChromeCreateClientParams): Promise<ChromeClient>;
    /**
     * List the instance's persisted session artifacts, optionally narrowed to one kind, also after
     * it ends, until each expires: `recording` for screen recordings, `networkLog` for the
     * captures of a tunnel started with `inspection.persist`.
     */
    listSessionArtifacts(
      id: string,
      kind?: SessionArtifactKind,
      options?: RequestOptions,
    ): APIPromise<SessionArtifact[]>;
    /** List the instance's persisted screen recordings, also after it ends, until each expires. */
    listRecordings(id: string, options?: RequestOptions): APIPromise<SessionArtifact[]>;
    /** List the instance's persisted console captures, also after it ends, until each expires. */
    listAppLogs(id: string, options?: RequestOptions): APIPromise<SessionArtifact[]>;
    /** List the instance's persisted network captures, each a HAR, until each expires. */
    listNetworkLogs(id: string, options?: RequestOptions): APIPromise<SessionArtifact[]>;
  }
}

// The method body lives in a subclass and is grafted onto the generated class,
// as for the other instance types, so generated files need no patch.
class ChromeInstancesHelpers extends ChromeInstances {
  override async createClient(params: ChromeCreateClientParams): Promise<ChromeClient> {
    const { apiUrl, token, send, commands } = await connectDesktopClient(params, '[ChromeInstance]');
    // The browser runs no apps, so the client takes only the screen commands both desktops share.
    const {
      disconnect,
      keepAlive,
      getConnectionState,
      onConnectionStateChange,
      screenshot,
      tap,
      typeText,
      pressKey,
      scroll,
      drag,
    } = commands;
    return {
      disconnect,
      keepAlive,
      getConnectionState,
      onConnectionStateChange,
      screenshot,
      tap,
      typeText,
      pressKey,
      scroll,
      drag,
      ...desktopRecording({ apiUrl, token, send }),
      openUrl(url, options) {
        return openChromeUrl({ apiUrl, token }, url, options);
      },
      ...desktopFilesApi({ apiUrl, token, guestPath: nodePath.posix, home: chromeFilesFolder }),
      startAppLogCapture(options) {
        return send(
          'startAppLogCapture',
          persistFields(options?.persist),
          (msg) => msg['captureId'] as string,
        );
      },
      stopAppLogCapture() {
        return send('stopAppLogCapture', {}, undefined, captureStopTimeoutMs);
      },
      streamAppLogCapture(handlers) {
        return streamSessionEntries<SessionLogLine>({
          url: `${apiUrl}/session/applogs/events`,
          token,
          onEntry: handlers.onLine,
          onReplayed: handlers.onReplayed,
          onError: handlers.onError,
        });
      },
      startNetworkCapture(options) {
        const bodyLimit = options?.bodyLimit;
        if (bodyLimit !== undefined && (!Number.isInteger(bodyLimit) || bodyLimit < 0)) {
          throw new Error('bodyLimit must be a non-negative integer');
        }
        return send(
          'startNetworkCapture',
          { ...persistFields(options?.persist), ...(bodyLimit !== undefined ? { bodyLimit } : {}) },
          (msg) => msg['captureId'] as string,
        );
      },
      stopNetworkCapture() {
        return send('stopNetworkCapture', {}, undefined, captureStopTimeoutMs);
      },
      streamNetworkCapture(handlers) {
        const url = new URL(`${apiUrl}/session/network/events`);
        // EventSource sends no headers, so the token rides in the query, as on a tunnel's stream.
        url.searchParams.set('token', token);
        const stream = followInspectionEvents(url.toString(), {
          onEvent: handlers.onEvent,
          ...(handlers.onError ? { onError: handlers.onError } : {}),
        });
        return stream.close;
      },
      setBlockedDomains(domains) {
        return requestBlockedDomains(`${apiUrl}/blocked-domains`, token, domains);
      },
      getBlockedDomains() {
        return requestBlockedDomains(`${apiUrl}/blocked-domains`, token);
      },
      startTunnel(tunnelOptions) {
        return startDestinationTcpTunnel(
          deriveDestinationTunnelURL(apiUrl),
          token,
          destinationTunnelDialOptions(tunnelOptions, params.logLevel ?? 'info'),
        );
      },
      getTunnelStatus() {
        return getDestinationTunnelStatus(apiUrl, token);
      },
      async stopTunnel(tunnelId) {
        await stopDestinationTunnel(apiUrl, token, tunnelId);
      },
    };
  }
}

const openUrlTimeoutMs = 30_000;

/**
 * Load a URL in the browser's first tab, the first page target Chrome lists, and bring that tab to
 * the front. With no tab open, it opens one first. Resolves once the browser has the response,
 * before the page finishes loading; a URL that cannot load, such as an unknown host, rejects. It
 * goes through the instance's DevTools relay at `<apiUrl>/cdp`, so
 * it needs no signaling connection and no {@link ChromeClient}.
 */
export async function openChromeUrl(
  instance: { apiUrl: string; token: string },
  url: string,
  options?: ChromeOpenUrlOptions,
): Promise<void> {
  if (!url) throw new Error('url must not be empty');
  const { token } = instance;
  const timeoutMs = options?.timeoutMs ?? openUrlTimeoutMs;
  let base = instance.apiUrl;
  while (base.endsWith('/')) base = base.slice(0, -1);
  const cdpUrl = `${base.replace(/^http/, 'ws')}/cdp`;
  const agent = nodeProxyTransport.getWebSocketAgent(cdpUrl);
  const ws = new WebSocket(cdpUrl, {
    headers: { Authorization: `Bearer ${token}` },
    ...(agent && { agent }),
    perMessageDeflate: false,
  });

  const pending = new Map<
    number,
    { method: string; resolve: (r: any) => void; reject: (e: Error) => void }
  >();
  let failure: Error | undefined;
  const fail = (err: Error) => {
    failure ??= err;
    for (const call of pending.values()) call.reject(failure);
    pending.clear();
  };
  const timer = setTimeout(() => {
    fail(new Error(`openUrl timed out after ${timeoutMs} ms`));
    ws.terminate();
  }, timeoutMs);
  ws.on('message', (data) => {
    let msg: { id?: number; result?: unknown; error?: { message?: string } };
    try {
      msg = JSON.parse(data.toString());
    } catch {
      return;
    }
    // Events carry no id; only replies to this client's calls matter.
    const call = msg.id !== undefined ? pending.get(msg.id) : undefined;
    if (!call) return;
    pending.delete(msg.id!);
    if (msg.error) call.reject(new Error(`${call.method} failed: ${msg.error.message ?? 'unknown error'}`));
    else call.resolve(msg.result ?? {});
  });
  ws.on('error', (err) => fail(new Error(`DevTools connection failed: ${err.message}`)));
  ws.on('close', () => fail(new Error('DevTools connection closed')));

  let nextId = 0;
  const call = <T>(method: string, params: Record<string, unknown> = {}, sessionId?: string): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      if (failure) return reject(failure);
      const id = ++nextId;
      pending.set(id, { method, resolve, reject });
      ws.send(JSON.stringify({ id, method, params, ...(sessionId && { sessionId }) }));
    });

  try {
    await new Promise<void>((resolve, reject) => {
      if (failure) return reject(failure);
      ws.once('open', () => resolve());
      ws.once('error', () => reject(failure));
      ws.once('close', () => reject(failure));
    });
    const { targetInfos } = await call<{ targetInfos: Array<{ targetId: string; type: string }> }>(
      'Target.getTargets',
    );
    // A new tab opens blank, so the navigation below reports a failed load as it does in any tab.
    const targetId =
      targetInfos.find((target) => target.type === 'page')?.targetId ??
      (await call<{ targetId: string }>('Target.createTarget', { url: 'about:blank' })).targetId;
    const { sessionId } = await call<{ sessionId: string }>('Target.attachToTarget', {
      targetId,
      flatten: true,
    });
    const { errorText } = await call<{ errorText?: string }>('Page.navigate', { url }, sessionId);
    if (errorText) throw new Error(`Chrome could not open ${url}: ${errorText}`);
    await call('Target.activateTarget', { targetId });
  } finally {
    clearTimeout(timer);
    ws.removeAllListeners('close');
    ws.close();
  }
}

ChromeInstances.prototype.createClient = ChromeInstancesHelpers.prototype.createClient;

ChromeInstances.prototype.listSessionArtifacts = function (
  this: ChromeInstances,
  id: string,
  kind?: SessionArtifactKind,
  options?: RequestOptions,
): APIPromise<SessionArtifact[]> {
  return this._client.get(path`/v1/chrome_instances/${id}/session_artifacts`, {
    ...options,
    query: { ...options?.query, ...(kind && { kind }) },
  });
};

ChromeInstances.prototype.listAppLogs = function (this: ChromeInstances, id, options) {
  return this.listSessionArtifacts(id, 'appLog', options);
};

ChromeInstances.prototype.listNetworkLogs = function (this: ChromeInstances, id, options) {
  return this.listSessionArtifacts(id, 'networkLog', options);
};

ChromeInstances.prototype.listRecordings = function (this: ChromeInstances, id, options) {
  return this.listSessionArtifacts(id, 'recording', options);
};
