import { assetSourceFields, type AssetSource } from './internal/asset-source';
export type { AssetSource } from './internal/asset-source';
import { WebSocket, Data } from 'ws';
import { execFile } from 'node:child_process';
import fs from 'fs';
import path from 'path';
import os from 'os';
import crypto from 'crypto';

import { profileApp, type InstanceAddress } from './internal/app-profiling';
import { downloadFileToLocalPath } from './internal/download-file';
import { savePrivateFile } from './internal/file-transfer';
import { bootstrapAndroidBasisCache } from './internal/android-basis-cache';
import { nodeProxyTransport } from './internal/proxy-transport';
import { HANDSHAKE_TIMEOUT_MS, isTransientHandshakeError } from './internal/signaling-transport';
import { startTcpTunnel, isNonRetryableError } from './tunnel';
import type { Tunnel } from './tunnel';
import { syncFolder, type FolderSyncOptions, type SyncFolderResult } from './folder-sync';
import {
  destinationTunnelDialOptions,
  startDestinationTcpTunnel,
  type DestinationTcpTunnel,
  type DestinationTunnelStartOptions,
} from './destination-tunnel-dialer';
import {
  getDestinationTunnelStatus,
  stopDestinationTunnel,
  type DestinationTunnelStatus,
} from './internal/destination-tunnel-management';
import { deriveDestinationTunnelURL } from './internal/destination-tunnel-url';
import { androidBlockedDomainsUrl, requestBlockedDomains } from './internal/blocked-domains';
import { addTrustedCaCertificate, type TrustedCaCertificate } from './internal/trusted-ca';
import { persistFields, ttlFields, type PersistOption } from './internal/persist-option';
import { streamSessionEntries } from './internal/session-stream';
import type {
  BatterySample,
  PerformanceSample,
  SessionLogLine,
  SessionEvent,
} from './resources/session-artifacts';
import { LogcatProcess } from './logcat-process';
import { bearer, currentToken, type TokenSource } from './token-source';

export { AppProfilingUnavailableError } from './internal/app-profiling';
export { type PersistOption } from './internal/persist-option';
export { LogStream, type LogStreamEvents } from './log-stream';
export { LogcatProcess, type LogcatProcessEvents } from './logcat-process';

const ANDROID_RECORDING_PATH = '/data/local/tmp/recordings/video_recording.mp4';
const ANDROID_SIGNALING_PATH = '/ws';

/** Transparent destination tunnel from the Android instance to this machine. */
export type DestinationTunnel = DestinationTcpTunnel;
export type DestinationTunnelOptions = DestinationTunnelStartOptions;

export type { TrustedCaCertificate } from './internal/trusted-ca';
export type { DestinationTunnelStatus } from './internal/destination-tunnel-management';

/**
 * Connection state of the instance client
 */
export type ConnectionState = 'connecting' | 'connected' | 'disconnected' | 'reconnecting';

/**
 * Callback function for connection state changes
 */
export type ConnectionStateCallback = (state: ConnectionState) => void;

function deriveEndpointWebSocketUrl(apiUrl: string): string {
  const parsed = new URL(apiUrl);
  parsed.protocol = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
  parsed.search = '';
  parsed.hash = '';
  parsed.pathname = `${parsed.pathname.replace(/\/$/, '')}${ANDROID_SIGNALING_PATH}`;
  return parsed.toString().replace(/\/$/, '');
}

function buildDownloadUrl(apiUrl: string, recordingId?: string): string {
  const filePath =
    recordingId ? `/data/local/tmp/recordings/recording_${recordingId}.mp4` : ANDROID_RECORDING_PATH;
  return `${apiUrl}/files?path=${encodeURIComponent(filePath)}`;
}

function assertRecordingId(recordingId: string): void {
  if (/^[a-z0-9][a-z0-9_-]{0,63}$/.exec(recordingId)?.[0] !== recordingId) {
    throw new Error(
      'recordingId must be 1–64 lowercase letters, digits, underscores or hyphens, start with a letter or digit',
    );
  }
}

export type RecordingOptions = { quality?: RecordingQuality; persist?: PersistOption };
export type RecordingDestination = { presignedUrl?: string; localPath?: string };

function assertBandwidthKbps(field: keyof WifiBandwidthOptions, value: number): void {
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`${field} must be a non-negative integer Kbps value`);
  }
}

async function assertApkFile(filePath: string): Promise<void> {
  const st = await fs.promises.stat(filePath).catch(() => null);
  if (!st?.isFile()) {
    throw new Error(`APK file not found: ${filePath}`);
  }
  const fd = await fs.promises.open(filePath, 'r');
  try {
    const buf = Buffer.alloc(4);
    const { bytesRead } = await fd.read(buf, 0, 4, 0);
    if (bytesRead < 4 || buf[0] !== 0x50 || buf[1] !== 0x4b) {
      throw new Error(`File is not an APK/ZIP archive: ${filePath}`);
    }
  } finally {
    await fd.close();
  }
}

/**
 * A client for interacting with a Limbar instance
 */
export type InstanceClient = {
  /**
   * Take a screenshot of the current screen
   * @returns A promise that resolves to the screenshot data
   */
  screenshot: () => Promise<ScreenshotData>;
  /**
   * Fetch Android UI hierarchy from UIAutomator.
   */
  getElementTree: (options?: AndroidElementTreeOptions) => Promise<ElementTreeData>;
  /**
   * Find matching elements by Android-native selector.
   */
  findElement: (selector: AndroidSelector, limit?: number) => Promise<FindElementResult>;
  /**
   * Tap an element by selector/reference (or explicit coordinates).
   */
  tap: (target: AndroidElementTarget) => Promise<TapResult>;
  /**
   * Set text into an element or currently focused input.
   */
  setText: (target: AndroidElementTarget | undefined, text: string) => Promise<SetTextResult>;
  /**
   * Press an Android key by key name, optionally with modifiers.
   * Accepted key strings are case-insensitive and may be names like `'BACK'`,
   * `'ENTER'`, `'BACKSPACE'`, `'LEFT'`, any single US keyboard character like
   * `'a'`, `'4'` or `'@'`, or full Android constants like `'KEYCODE_TAB'`.
   * A single digit types that digit: for Back, pass `'BACK'`, not `'4'`.
   * Supported modifiers are `'shift'`, `'ctrl'`/`'control'`, `'alt'`/`'option'`,
   * `'meta'`/`'command'`/`'cmd'`, `'sym'`, and `'fn'`/`'function'`.
   */
  pressKey: (key: string, modifiers?: string[]) => Promise<PressKeyResult>;
  /**
   * Scroll around the entire screen.
   */
  scrollScreen: (direction: ScrollDirection, amount?: number) => Promise<ScrollResult>;
  /**
   * Scroll inside an element matched by selector/reference.
   */
  scrollElement: (
    target: AndroidElementTarget,
    direction: ScrollDirection,
    amount?: number,
  ) => Promise<ScrollResult>;
  /**
   * Open a URL/deeplink on Android.
   */
  openUrl: (url: string) => Promise<OpenUrlResult>;
  /**
   * Run a sequence of actions in order inside the instance, without a client
   * round trip between steps. On the first failing action the batch stops and
   * this method rejects with that action's error message. On success it
   * resolves with one result per submitted action.
   *
   * Besides the single-action commands (`tap`, `setText`, `pressKey`,
   * `scrollScreen`, `scrollElement`, `openUrl`) this accepts:
   * - `wait` for delays between actions,
   * - raw touches (`touchDown`/`touchMove`/`touchUp`) for drags, swipes,
   *   long presses and two-finger gestures such as pinch.
   *
   * A touch left down at the end of a batch stays down for the next batch from
   * the same connection, and is cancelled when that connection closes or a
   * later action in its batch fails. Taps, scrolls and a `setText` that taps
   * its target are refused while a touch is down.
   *
   * The default timeout grows with the batch (sum of `wait` durations, plus 2s
   * per action, plus a 30s base). Pass `options.timeoutMs` to override.
   *
   * @param actions The actions to run in order.
   * @param options.timeoutMs Custom client-side timeout in milliseconds.
   * @throws If any action fails. Later actions do not run.
   */
  performActions: (
    actions: PerformAction[],
    options?: { timeoutMs?: number },
  ) => Promise<PerformActionsResult>;
  /**
   * Launch an installed app by package name.
   *
   * Pass `onExit` to be notified when the app shuts down. The callback receives
   * the app's recent logcat output and structured exit details, including the
   * crash stack trace when the app crashed, so failures can be diagnosed
   * without a follow-up round trip.
   *
   * @param packageName Package name of the app to launch
   * @param options Optional launch options:
   *   - mode: 'ForegroundIfRunning' (default) brings the app to foreground if
   *     already running; 'RelaunchIfRunning' kills and relaunches it
   *   - onExit: callback invoked once when the app shuts down
   *   - onHang: callback invoked while the app's main thread hangs, and at each hang's end
   */
  launchApp: (packageName: string, options?: LaunchAppOptions) => Promise<LaunchAppResult>;
  /**
   * Terminate a running app by package name (force-stop). If the app was
   * launched with an `onExit` callback, that callback fires with reason
   * `'terminated'`.
   *
   * @param packageName Package name of the app to terminate
   */
  terminateApp: (packageName: string) => Promise<void>;
  /**
   * List the launchable apps installed on the instance, each with its package
   * name (as `bundleId`), display name, install type (`user` or `system`),
   * and, when available, a small base64 PNG icon.
   */
  listApps: () => Promise<InstalledApp[]>;
  /**
   * Watch an app's exit/crash without launching it through {@link launchApp},
   * e.g. for apps that are already running or will be opened via a deeplink
   * (see {@link openUrl}). The callback fires once, with the same payload as a
   * launch-attached `onExit` (recent logs plus crash/ANR details), when the app
   * crashes, ANRs, exits, or is terminated.
   *
   * The app must be installed, but does not need to be running yet: if it
   * starts later, its processes are picked up automatically.
   *
   * @param packageName Package name of the app to watch
   * @param onExit Called once when the watched app shuts down
   * @returns A handle whose `stop()` cancels the watch
   */
  watchApp: (packageName: string, onExit: LaunchAppExitCallback) => Promise<AppWatch>;
  /**
   * Monitor an app without launching it through {@link launchApp}, for example an app a test
   * runner relaunches or one opened with {@link openUrl}. `onExit` fires at every exit of the app,
   * with the same payload as a launch-attached `onExit`. `onHang` fires for each sample of a
   * main-thread hang (no answer for 1 second or more) and once at its end. The monitor outlives
   * exits and relaunches. It ends when you stop it, or when this client's connection drops.
   *
   * The app must be installed, but does not need to be running yet. Hangs are seen while the app
   * is on screen, and each app process reports at most 100. An app that stops responding for so
   * long that Android calls it an ANR is killed, and exits with reason `anr`. Instances that
   * predate monitors reject the call after 10 seconds.
   *
   * @param packageName Package name of the app to monitor
   * @param callbacks `onExit`, `onHang`, or both
   * @returns A handle whose `stop()` ends the monitor
   */
  monitorApp: (packageName: string, callbacks: AppMonitorCallbacks) => Promise<AppWatch>;
  /**
   * Play an on-device WAV/MP3 file as microphone input.
   *
   * The file must already exist on the Android instance, for example after
   * uploading it with {@link pushFile} or pushing it with ADB.
   */
  playOnMicrophone: (path: string, options?: PlayOnMicrophoneOptions) => Promise<PlayOnMicrophoneResult>;
  /**
   * Upload a local file to the instance, without needing an ADB connection.
   *
   * With no destination, the instance stores the file under an internal name
   * and returns its path. With a destination, behaves like `adb push`: the
   * write is performed with the same permissions the ADB shell user has, so
   * writable locations (e.g. `/data/local/tmp`, `/sdcard`) succeed and
   * protected ones are rejected, exactly as they would be for `adb push`.
   *
   * @param path The path of the local file to upload.
   * @param destination Optional absolute path on the instance to write to.
   * @returns A promise that resolves to the absolute path of the file on the
   *   instance, usable with {@link playOnMicrophone}.
   */
  pushFile: (path: string, destination?: string) => Promise<string>;
  /**
   * Download a file from the instance, without needing an ADB connection.
   *
   * Behaves like `adb pull`: the read is performed with the same permissions
   * the ADB shell user has, so readable locations (e.g. `/data/local/tmp`,
   * `/sdcard`) succeed and protected ones are rejected, exactly as they would
   * be for `adb pull`.
   *
   * The content is streamed to `localPath` without being buffered in memory,
   * so arbitrarily large files can be pulled.
   *
   * @param path Absolute path of the file on the instance.
   * @param localPath Local path to stream the file to.
   */
  pullFile: (path: string, localPath: string) => Promise<void>;
  /**
   * Play a local video file as the camera feed.
   *
   * Uploads the file to the instance and switches the virtual camera source
   * to it, replacing the live WebRTC camera until {@link clearCameraVideo} is
   * called. Apps see the video through their regular Camera2/CameraX
   * pipeline, and the file's audio track (if any) plays through the
   * microphone in sync.
   *
   * By default the video loops; with `loop: false` it plays once and the
   * feed freezes on the last frame.
   *
   * @param path The path of the local video file to play as the camera.
   * @param opts Playback options (currently just `loop`).
   * @throws If the file has no decodable video track or the instance does not
   *   support camera injection (Android 14 and older).
   */
  setCameraVideo: (path: string, opts?: CameraVideoOptions) => Promise<void>;
  /**
   * Stop video-file camera playback and restore the default WebRTC camera
   * source. Safe to call when no video is playing.
   */
  clearCameraVideo: () => Promise<void>;
  /**
   * Run a shell command on the instance, without needing `adb` installed
   * locally. The command runs with the same permissions the ADB shell user
   * has (exactly like `adb shell`), and its stdout, stderr, and exit code are
   * returned separately.
   *
   * The command and each argument are safely quoted before being sent, so
   * argument values cannot be interpreted as extra shell syntax (no injection
   * from untrusted args), mirroring `child_process.execFile`:
   *
   * ```ts
   * await client.adbShell('pm', ['list', 'packages', '-3']);
   * await client.adbShell('getprop', ['ro.build.version.sdk']);
   * ```
   *
   * To use shell features such as pipes or redirection, invoke a shell
   * explicitly and pass the script as an argument:
   *
   * ```ts
   * await client.adbShell('sh', ['-c', 'dumpsys battery | grep level']);
   * ```
   *
   * @param command The executable or shell builtin to run.
   * @param args Arguments passed to the command; each is individually quoted.
   * @throws If the command times out or the ADB transport is unavailable. A
   *   non-zero `exitCode` is returned in the result, not thrown.
   */
  adbShell: (command: string, args?: string[], options?: AdbShellOptions) => Promise<AdbShellResult>;
  /**
   * Run logcat with the given arguments and stream its output over a
   * per-run SSE stream. Arguments are forwarded to logcat verbatim, so dump
   * vs follow is logcat's own vocabulary: `['-d']` or `['-t', '50']` exits
   * after the dump, `['-T', '50']` or no arguments follows until
   * {@link LogcatProcess.stop}. 'exit' fires with logcat's exit code.
   */
  logcat: (args?: string[]) => LogcatProcess;
  /**
   * Set Android Wi-Fi bandwidth limits in Kbps. Omit a direction to leave it unchanged;
   * pass `0` to clear that direction's limit.
   */
  setWifiBandwidth: (options: WifiBandwidthOptions) => Promise<void>;
  /**
   * Start recording device video. Use stopRecording() to finish the recording.
   * When provided, `quality` must be one of `5`, `6`, `7`, `8`, `9`, or `10`.
   * The server default is `5`.
   * With `persist`, the completed recording is uploaded to Limrun's bucket
   * when the recording stops or the instance terminates; list it with
   * `androidInstances.listRecordings`.
   */
  startRecording: (options?: RecordingOptions) => Promise<void>;
  /**
   * Stop the active server-side recording.
   * If `saveTo.presignedUrl` is provided, the server uploads the completed file there before resolving.
   * If `saveTo.localPath` is provided, the client downloads the completed file to that path.
   * Returns a download URL for the completed recording.
   */
  stopRecording: (saveTo: RecordingDestination) => Promise<string>;
  /**
   * Start an independent Android recording and return its ID once its first keyframe is written.
   * Concurrent recordings share one encoder and must use the same quality, which defaults to 5.
   * Up to eight recordings can be active or uploading. They can stop in any order.
   * Omit recordingId to generate one. IDs cannot be reused during the instance lifetime.
   * Requires an Android runtime that supports recording sessions.
   */
  startRecordingSession: (options?: RecordingOptions & { recordingId?: string }) => Promise<string>;
  /**
   * Stop the given recording, or the most recently started active recording when omitted. Other recordings continue during finalization and upload.
   * Returns a token-protected download URL unique to this recording, valid for the instance's lifetime.
   * Uploads to presignedUrl and downloads to localPath complete before this call resolves.
   */
  stopRecordingSession: (recordingId?: string, saveTo?: RecordingDestination) => Promise<string>;
  /**
   * Start capturing an app's logcat output (one JSONL object per line) for
   * the given package name. One app log capture runs at a time; the server
   * rejects a second start. With `persist`, the capture is uploaded to
   * Limrun's bucket when it stops or the instance terminates; list it with
   * `androidInstances.listAppLogs`.
   */
  startAppLogCapture: (options: { bundleId: string; persist?: PersistOption }) => Promise<void>;
  /** Stop the active app log capture. */
  stopAppLogCapture: () => Promise<void>;
  /**
   * Start capturing the coalesced event log of user and agent actions (one
   * JSONL object per line). One event capture runs at a time; the server
   * rejects a second start. With `persist`, the capture is uploaded to
   * Limrun's bucket when it stops or the instance terminates; list it with
   * `androidInstances.listEvents`.
   */
  startEventCapture: (options?: { persist?: PersistOption }) => Promise<void>;
  /** Stop the active event capture. */
  stopEventCapture: () => Promise<void>;
  /**
   * Start saving the running apps' {@link PerformanceSample}s. The instance
   * samples whether or not anything listens, so this capture always persists:
   * it is uploaded to Limrun's bucket when it stops or the instance
   * terminates, kept for `ttlSeconds` (server default 72h); list it with
   * `androidInstances.listPerformanceCaptures`. One performance capture runs
   * at a time; the server rejects a second start.
   *
   * On an image with a battery estimate it also saves the
   * {@link BatterySample}s, counted from the capture's start, as a separate
   * file; list it with `androidInstances.listBatteryCaptures`.
   */
  startPerformanceCapture: (options?: { ttlSeconds?: number }) => Promise<void>;
  /** Stop the active performance capture, and its battery capture, and upload them. */
  stopPerformanceCapture: () => Promise<void>;
  /**
   * Tail the live app log stream fed by {@link startAppLogCapture}. On
   * connect the instance replays its recent buffer (up to 1000 lines), then
   * delivers lines as they are captured; a dropped connection reconnects
   * and resumes exactly where it left off, so every line is delivered once.
   * The stream is independent of this client's websocket and survives
   * {@link disconnect}; `onError` fires at most once and the stream is
   * closed: at once with a `SessionStreamRejectedError` when the
   * instance refuses it (404 once the instance is gone), or after it has
   * kept failing for several minutes. Returns a function that closes it.
   */
  streamAppLogCapture: (handlers: {
    onLine: (line: SessionLogLine) => void;
    onError?: (error: Error) => void;
  }) => () => void;
  /**
   * Tail the live coalesced event log fed by {@link startEventCapture}.
   * Same delivery and lifecycle semantics as {@link streamAppLogCapture}.
   */
  streamEventCapture: (handlers: {
    onEvent: (event: SessionEvent) => void;
    onError?: (error: Error) => void;
  }) => () => void;
  /**
   * Tail the running apps' {@link PerformanceSample}s; no capture is needed.
   * On connect the instance replays its recent samples, so a late subscriber
   * still sees history. Same reconnect and lifecycle semantics as
   * {@link streamAppLogCapture}, except that a gap longer than the replay
   * window loses the samples in between.
   */
  streamPerformance: (handlers: PerformanceStreamHandlers) => () => void;
  /**
   * Report the memory of a running app: its footprint, its Java and native heaps, how many
   * activities and views it holds, and Android's own report. The app keeps running. Only apps you
   * installed can be inspected.
   *
   * More `objects.activities` than `openActivities`, still so after a garbage collection, means
   * the app leaks activities; {@link heapDump} shows what holds them.
   *
   * @throws {AppProfilingUnavailableError} If the instance's runtime predates this.
   * @throws An error carrying the HTTP `status` when the instance refuses: 422 if the app is
   * not running, 409 while another report or heap dump is in progress.
   */
  memoryReport: (options?: MemoryReportOptions) => Promise<MemoryReport>;
  /**
   * Save the Java heap of a running app to `localPath` as an hprof file, which Android Studio's
   * profiler and LeakCanary's `shark-cli` open. Android collects garbage first, so what the file
   * holds is what something still refers to. The app stops for about a second, longer with a large
   * heap. Android allows this for debuggable apps only.
   *
   * The file holds everything the app had in memory, such as tokens and user data.
   *
   * @throws {AppProfilingUnavailableError} If the instance's runtime predates this.
   * @throws An error carrying the HTTP `status` when the instance refuses: 422 if the app is
   * not running or not debuggable, 409 while another report or heap dump is in progress.
   */
  heapDump: (localPath: string, options?: HeapDumpOptions) => Promise<void>;
  /**
   * Tail the instance's {@link BatterySample}s; see {@link streamBatteryEstimate}, which starts
   * the estimate. Same reconnect and lifecycle semantics as {@link streamPerformance}.
   */
  streamBatteryEstimate: (handlers: BatteryStreamHandlers) => () => void;
  /** Send an application-level keepAlive message on the control websocket. */
  keepAlive: () => void;
  /**
   * Disconnect from the Limbar instance
   */
  disconnect: () => void;

  /**
   * Establish an ADB tunnel to the instance.
   * Returns the local TCP port and a cleanup function.
   */
  startAdbTunnel: () => Promise<Tunnel>;

  /**
   * Transparently route declared Android TCP destinations through this
   * machine. Exact `localhost` routes are also reachable on-device as
   * `10.0.2.2:<port>`, following the emulator convention.
   *
   * The caller owns the returned tunnel and must close it. Disconnecting this
   * instance client does not close the tunnel.
   */
  startTunnel: (options: DestinationTunnelOptions) => Promise<DestinationTunnel>;

  /** Get the active destination tunnel and most recent terminal failure. */
  getTunnelStatus: () => Promise<DestinationTunnelStatus>;

  /** Stop the active destination tunnel only when its ID matches `tunnelId`. */
  stopTunnel: (tunnelId: string) => Promise<void>;

  /**
   * Trust a PEM-encoded CA certificate on the device, for example the CA of
   * an intercepting proxy. Apps, WebViews and the Chrome browser trust it on
   * their next connection. It lasts for the life of the instance.
   */
  addCaCertificate: (pem: string) => Promise<TrustedCaCertificate>;

  /**
   * Replace the names the emulator cannot resolve, so its apps and browser never
   * reach them, and return the list in force. Each entry is an exact name, or a
   * `*.` wildcard that covers every subdomain but not the name itself: blocking a
   * whole site takes both `example.com` and `*.example.com`. An empty list
   * unblocks everything. Connections an app already holds stay open until it
   * reconnects, so relaunch the app after blocking a site it has open.
   */
  setBlockedDomains: (domains: string[]) => Promise<string[]>;

  /** The names the emulator cannot resolve. */
  getBlockedDomains: () => Promise<string[]>;
  /**
   * Send a URL or { assetName } to the instance. Names require delegated asset read permission.
   * The instance will download the asset
   * and process it (currently APK install is supported). Resolves on success,
   * rejects with an Error on failure.
   */
  sendAsset: (source: AssetSource, timeoutMs?: number) => Promise<void>;

  /** Install an APK by exact asset name using the instance role. */
  installAppByName: (assetName: string, timeoutMs?: number) => Promise<void>;

  /**
   * Delta-sync a local APK to the instance and install it.
   */
  syncApp: (
    apkPath: string,
    opts?: {
      install?: boolean;
      watch?: boolean;
      /** Defaults to `ForegroundIfRunning`. Use `None` to install without launching. */
      launchMode?: FolderSyncOptions['launchMode'];
      basisCacheDir?: string;
      /**
       * Called while missing basis-seed ranges are downloaded from the instance. Fires
       * once with `(0, requiredDownloadBytes)` before transfer, then repeatedly as bytes
       * arrive. A full-download fallback restarts progress with the complete seed size.
       */
      onBasisDownloadProgress?: (downloadedBytes: number, totalBytes: number) => void;
      /** Called after every successful sync, including watch-triggered re-syncs. */
      onSyncComplete?: FolderSyncOptions['onSyncComplete'];
    },
  ) => Promise<SyncFolderResult>;

  /**
   * Get current connection state
   */
  getConnectionState: () => ConnectionState;

  /**
   * Register callback for connection state changes
   * @returns A function to unregister the callback
   */
  onConnectionStateChange: (callback: ConnectionStateCallback) => () => void;
};

/**
 * Controls the verbosity of logging in the client
 */
export type LogLevel = 'none' | 'error' | 'warn' | 'info' | 'debug';

export type PerformanceStreamOptions = {
  /** The instance's status.apiUrl. */
  apiUrl: string;
  /** The instance token. */
  token: string | TokenSource;
  onSample: (sample: PerformanceSample) => void;
  /**
   * Called after each connection's replay of recent samples. Android instances
   * do not send the signal yet, so it is never called for them today.
   */
  onReplayed?: (() => void) | undefined;
  /**
   * Called at most once, when the stream closes for good: at once with a
   * SessionStreamRejectedError (status 404 when the instance is gone or its runtime
   * predates performance), or after the give-up window when it stays unreachable.
   */
  onError?: ((error: Error) => void) | undefined;
};

/** What a performance stream reports to, without the instance's address. */
export type PerformanceStreamHandlers = Omit<PerformanceStreamOptions, 'apiUrl' | 'token'>;

/**
 * Tails the running apps' {@link PerformanceSample}s of an Android instance with only its apiUrl
 * and token, without the WebSocket an {@link InstanceClient} opens. The instance samples every app
 * you installed once a second; on connect it replays its recent samples, then sends new ones.
 * Call the returned function to stop.
 */
export function streamPerformance(options: PerformanceStreamOptions): () => void {
  return streamSessionEntries<PerformanceSample>({
    url: `${options.apiUrl}/session/performance/events`,
    token: options.token,
    onEntry: options.onSample,
    onReplayed: options.onReplayed,
    onError: options.onError,
  });
}

/** Which app {@link InstanceClient.memoryReport} inspects. */
export type MemoryReportOptions = {
  /** The app's package name. Defaults to the app on screen. */
  bundleId?: string;
};

/** Which app {@link InstanceClient.heapDump} dumps. */
export type HeapDumpOptions = {
  /** The app's package name. Defaults to the app on screen. */
  bundleId?: string;
};

/** The size of one of an app's heaps, and how much of it is allocated. */
export type HeapUsage = {
  sizeBytes: number;
  allocatedBytes: number;
};

/** The memory of a running app at one moment. */
export type MemoryReport = {
  /** The app's package name. */
  bundleId: string;
  /** The process that was inspected: the app's main one. */
  pid: number;
  /** The app's memory footprint when the report started, as {@link PerformanceSample} counts it. */
  footprintBytes: number;
  /** The highest footprint the instance sampled of this process. */
  peakFootprintBytes: number;
  /** Absent, like `nativeHeap` and `objects`, when Android's report could not be read. */
  javaHeap?: HeapUsage;
  nativeHeap?: HeapUsage;
  /** UI objects the process holds, whether or not anything still shows them. */
  objects?: {
    activities: number;
    views: number;
    viewRoots: number;
    contexts: number;
    webViews: number;
  };
  /** The app's activities that Android has open. Absent when a hung app kept Android from counting them. */
  openActivities?: number;
  /** The process's part of `dumpsys meminfo`, as Android printed it. */
  report: string;
};

/**
 * Reports a running app's memory with only the instance's apiUrl and token, without the
 * WebSocket an {@link InstanceClient} opens. It behaves as {@link InstanceClient.memoryReport}.
 */
export async function memoryReport(options: MemoryReportOptions & InstanceAddress): Promise<MemoryReport> {
  return profileApp(
    options,
    'memoryReport',
    '/performance/memory',
    { bundleId: options.bundleId },
    40,
    (response) => response.json() as Promise<MemoryReport>,
  );
}

/**
 * Saves a running app's Java heap with only the instance's apiUrl and token, without the
 * WebSocket an {@link InstanceClient} opens. It behaves as {@link InstanceClient.heapDump}.
 */
export async function heapDump(localPath: string, options: HeapDumpOptions & InstanceAddress): Promise<void> {
  // Two minutes for Android to write the file, and as long again to download it.
  return profileApp(
    options,
    'heapDump',
    '/performance/heap',
    { bundleId: options.bundleId },
    240,
    (response) => savePrivateFile(response, localPath),
  );
}

export type BatteryStreamOptions = {
  /** The instance's status.apiUrl. */
  apiUrl: string;
  /** The instance token. */
  token: string | TokenSource;
  onSample: (sample: BatterySample) => void;
  /**
   * Called at most once, when the stream closes for good: at once with a
   * SessionStreamRejectedError (status 404 when the instance is gone or its Android image has no
   * battery estimate), or after the give-up window when it stays unreachable.
   */
  onError?: ((error: Error) => void) | undefined;
};

/** What a battery stream reports to, without the instance's address. */
export type BatteryStreamHandlers = Omit<BatteryStreamOptions, 'apiUrl' | 'token'>;

/**
 * Tails an Android instance's battery estimate with only its apiUrl and token: how much of a
 * reference phone's battery the instance's activity would use, one {@link BatterySample} a second.
 *
 * The estimate runs from the instance's start until it is deleted, so a call replays up to ten
 * minutes of samples before sending new ones. Call the returned function to stop listening.
 */
export function streamBatteryEstimate(options: BatteryStreamOptions): () => void {
  return streamSessionEntries<BatterySample>({
    url: `${options.apiUrl}/session/battery/events`,
    token: options.token,
    onEntry: options.onSample,
    onError: options.onError,
  });
}

export type ScrollDirection = 'up' | 'down' | 'left' | 'right';
export enum RecordingQuality {
  Q5 = 5,
  Q6 = 6,
  Q7 = 7,
  Q8 = 8,
  Q9 = 9,
  Q10 = 10,
}

export type AndroidSelector = {
  resourceId?: string;
  text?: string;
  contentDesc?: string;
  className?: string;
  packageName?: string;
  index?: number;
  clickable?: boolean;
  enabled?: boolean;
  focused?: boolean;
  boundsContains?: {
    x: number;
    y: number;
  };
};

export type AndroidElementTarget = {
  selector?: AndroidSelector;
  x?: number;
  y?: number;
};

export type AndroidElementNode = {
  index?: string;
  text?: string;
  resourceId?: string;
  className?: string;
  packageName?: string;
  contentDesc?: string;
  clickable?: boolean;
  enabled?: boolean;
  focusable?: boolean;
  focused?: boolean;
  scrollable?: boolean;
  selected?: boolean;
  bounds?: string;
  parsedBounds?: {
    left: number;
    top: number;
    right: number;
    bottom: number;
    centerX: number;
    centerY: number;
  };
};

export type AndroidElementTreeOptions = {
  waitForIdleTimeoutMs?: number;
};

/**
 * Configuration options for creating an Instance API client
 */
export type InstanceClientOptions = {
  /**
   * HTTP base URL for the Android daemon. WebSocket control is derived from it
   * using the `/ws` path, and recording downloads use the same base URL.
   */
  apiUrl: string;
  /**
   * The URL of the ADB WebSocket endpoint.
   */
  adbUrl?: string;
  /**
   * The instance token, or a function that returns the current one. A token expires after some
   * hours, so pass a function when the client outlives it.
   */
  token: string | TokenSource;
  /**
   * Path to the ADB executable.
   * @default 'adb'
   */
  adbPath?: string;
  /**
   * Controls logging verbosity
   * @default 'info'
   */
  logLevel?: LogLevel;
  /**
   * Maximum number of reconnection attempts
   * @default 6
   */
  maxReconnectAttempts?: number;
  /**
   * Initial reconnection delay in milliseconds
   * @default 1000
   */
  reconnectDelay?: number;
  /**
   * Maximum reconnection delay in milliseconds
   * @default 30000
   */
  maxReconnectDelay?: number;
};

type ScreenshotResponse = {
  type: 'screenshot';
  dataUri: string;
  id: string;
};

type ScreenshotData = {
  dataUri: string;
};

export type ElementTreeData = {
  xml: string;
  nodes: AndroidElementNode[];
};

export type FindElementResult = {
  elements: AndroidElementNode[];
  count: number;
};

export type TapResult = {
  x: number;
  y: number;
};

export type SetTextResult = {
  textLength: number;
};

export type PressKeyResult = {
  key: string;
};

export type ScrollResult = {
  direction: ScrollDirection;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
};

export type OpenUrlResult = {
  url: string;
};

/**
 * One raw touch step in a {@link InstanceClient.performActions} batch, in
 * device pixels like {@link InstanceClient.tap}. Add `x2` and `y2` for a second
 * finger and keep the finger count the same from `touchDown` to `touchUp`.
 */
export type TouchPoint = {
  x: number;
  y: number;
  x2?: number;
  y2?: number;
};

/**
 * A single action in a {@link InstanceClient.performActions} batch. The `type`
 * names the matching single-action command and takes the same fields.
 *
 * Touch steps are deliberately unpaired so callers can build their own
 * gestures: a long press is `touchDown`, `wait`, `touchUp`; a drag adds
 * `touchMove` steps with `wait`s between them.
 */
export type PerformAction =
  | ({ type: 'tap' } & AndroidElementTarget)
  | ({ type: 'setText'; text: string } & AndroidElementTarget)
  | { type: 'pressKey'; key: string; modifiers?: string[] }
  | { type: 'scrollScreen'; direction: ScrollDirection; amount?: number }
  | ({ type: 'scrollElement'; direction: ScrollDirection; amount?: number } & AndroidElementTarget)
  | { type: 'openUrl'; url: string }
  | { type: 'wait'; durationMs: number }
  | ({ type: 'touchDown' } & TouchPoint)
  | ({ type: 'touchMove' } & TouchPoint)
  | ({ type: 'touchUp' } & TouchPoint);

/**
 * The result of one action in a {@link InstanceClient.performActions} batch.
 * `payload` holds what the matching single-action command returns, such as
 * the tapped point for `tap`. `error` is set on the action that failed.
 */
export type PerformActionResult = {
  type: PerformAction['type'];
  payload?: Record<string, unknown>;
  error?: { code?: string; message?: string; retriable?: boolean };
};

/** One result per submitted action, in order. */
export type PerformActionsResult = {
  results: PerformActionResult[];
};

export type LaunchAppMode = 'ForegroundIfRunning' | 'RelaunchIfRunning';

/**
 * Why a launched app shut down.
 * - `crash`: the app process crashed (Java or native); `crash` details are attached.
 * - `anr`: the app stopped responding and was killed; `anr` details are attached.
 * - `exit`: all of the app's processes exited without a crash.
 * - `terminated`: the app was stopped via {@link InstanceClient.terminateApp}.
 */
export type AppExitReason = 'crash' | 'anr' | 'exit' | 'terminated';

export type AppCrashInfo = {
  processName: string;
  pid: number;
  shortMsg: string;
  longMsg: string;
  /** Full stack trace of the crash (Java throwable trace or native crash summary). */
  stackTrace: string;
  timeMillis: number;
};

export type AppAnrInfo = {
  processName: string;
  pid: number;
  /** CPU/process state dump captured by the system when the ANR was detected. */
  processStats: string;
};

export type AppExitInfo = {
  packageName: string;
  reason: AppExitReason;
  crash?: AppCrashInfo;
  anr?: AppAnrInfo;
};

/**
 * Called when the launched app shuts down. The logs array contains one entry
 * per logcat line recently produced by the app (filtered by its UID), and
 * `info` carries the exit reason plus crash/ANR details when applicable.
 */
export type LaunchAppExitCallback = (logs: string[], info: AppExitInfo) => Promise<void> | void;

/**
 * A sample of an app's main-thread hang, or the hang's end. The main thread is hung once it has
 * not answered for 1 second. The instance samples a hang 1, 3, 6 and 10 seconds in, then reports
 * once more when the main thread answers or the app exits.
 */
export type AppHangInfo = {
  packageName: string;
  pid: number;
  /** Numbers the process's hangs from 1. A hang's samples and its end share it. */
  hangId: number;
  /** `false` for a sample while the main thread is still hung, `true` once it answered or the app exited. */
  ended: boolean;
  /** The hang's age at this sample, or its whole length at the end. */
  durationMs: number;
  /**
   * The main thread's run state at the sample: `running`, `waiting`, `uninterruptible` or
   * `stopped`. This and the fields below come with samples only, each left out when the instance
   * could not read it.
   */
  mainThreadState?: string;
  /**
   * CPU time the main thread used during the hang. Close to `durationMs` while `running` means the
   * app kept its main thread busy; near zero while `waiting` means it waited, for a lock or a
   * network call for example.
   */
  mainThreadCpuMs?: number;
  /** The part of `mainThreadCpuMs` spent in the kernel. */
  mainThreadKernelMs?: number;
  /** CPU time all of the app's threads used during the hang. */
  appCpuMs?: number;
  /** Pages the app read in from disk during the hang. */
  pageIns?: number;
  /** The app's memory footprint at the sample. */
  footprintBytes?: number;
  /**
   * The main thread's stack, followed by the stack of the thread that holds the lock it waits for,
   * if any. Only instances whose Android image can read app stacks send it.
   */
  stackTrace?: string;
};

/** Called for each sample of a hang and once at its end. */
export type AppHangCallback = (info: AppHangInfo) => Promise<void> | void;

/** What {@link InstanceClient.monitorApp} reports. Pass either callback or both. */
export type AppMonitorCallbacks = {
  /** Called at every exit of the app. */
  onExit?: LaunchAppExitCallback;
  /** Called for each sample of a main-thread hang and once at its end. */
  onHang?: AppHangCallback;
};

export type LaunchAppOptions = {
  /**
   * Launch behavior when the app may already be running.
   * Defaults to `ForegroundIfRunning` server-side.
   */
  mode?: LaunchAppMode;
  /** Called when the launched app exits, crashes, ANRs, or is terminated. */
  onExit?: LaunchAppExitCallback;
  /**
   * Called for each sample of the launched app's main-thread hangs and once at each hang's end,
   * until the app exits. Instances that predate hang reports launch the app without them. See
   * {@link InstanceClient.monitorApp}.
   */
  onHang?: AppHangCallback;
};

export type LaunchAppResult = {
  packageName: string;
};

/**
 * One entry of {@link InstanceClient.listApps}. The package name is carried
 * as `bundleId` so the shape matches iOS's listApps.
 */
export type InstalledApp = {
  bundleId: string;
  name: string;
  installType: string;
  /** App icon as a base64-encoded 64px PNG; absent when the runtime could not extract one. */
  icon?: string;
  /** Install time as epoch milliseconds; absent when the runtime cannot tell. */
  installedAt?: number;
};

/** Handle for a watch registered via {@link InstanceClient.monitorApp} or {@link InstanceClient.watchApp}. */
export type AppWatch = {
  /** Identifier of this watch on the server. */
  execId: string;
  /** Cancels the watch; its callbacks will not be invoked afterwards. */
  stop: () => Promise<void>;
};

export type PlayOnMicrophoneOptions = {
  once?: boolean;
};

/**
 * Options for playing a video file as the virtual camera feed.
 */
export type CameraVideoOptions = {
  /**
   * Whether to restart the video when it ends. When false the video
   * plays once and the camera feed freezes on its last frame.
   * @default true
   */
  loop?: boolean;
};

export type PlayOnMicrophoneResult = {
  /** Duration of the decoded audio in microseconds. */
  duration: number;
  once: boolean;
  generation: number;
};

export type WifiBandwidthOptions = {
  downKbps?: number;
  upKbps?: number;
};

/**
 * Quotes each token so the remote `sh -c` receives them as literal,
 * separate arguments — values cannot inject extra shell syntax. Uses
 * POSIX single-quoting: wrap in single quotes and escape embedded single
 * quotes as `'\''`.
 */
function quoteShellArgs(tokens: string[]): string {
  return tokens.map((token) => `'${token.replace(/'/g, `'\\''`)}'`).join(' ');
}

/**
 * Options for {@link InstanceClient.adbShell}.
 */
export type AdbShellOptions = {
  /** Secret references resolved by Android before running the shell command. */
  envFromSecret?: Record<string, string>;
  /**
   * Maximum time to wait for the command to finish, in milliseconds.
   * @default 30000
   */
  timeoutMs?: number;
  /**
   * Encoding used to decode stdout/stderr into strings.
   * @default 'utf8'
   */
  encoding?: BufferEncoding;
};

/**
 * Result of a shell command run via {@link InstanceClient.adbShell}.
 */
export type AdbShellResult = {
  /** Standard output, decoded with the requested encoding. */
  stdout: string;
  /** Standard error, decoded with the requested encoding. */
  stderr: string;
  /** Process exit code (`-1` if the device reported no exit status). */
  exitCode: number;
  /** True if output exceeded the capture limit and was truncated. */
  truncated: boolean;
};

type EmptyCommandResult = Record<string, never>;

type ScreenshotErrorResponse = {
  type: 'screenshotError';
  message: string;
  id: string;
};

type AssetRequest = { type: 'asset'; id: string } & ({ url: string } | { assetName: string });

type AssetResultResponse = {
  type: 'assetResult';
  result: 'success' | 'failure' | string;
  url?: string;
  assetName?: string;
  id?: string;
  message?: string;
};

type CommandError = {
  code?: string;
  message?: string;
  retriable?: boolean;
};

type ScreenshotResultMessage = {
  type: 'screenshotResult';
  id: string;
  payload?: ScreenshotData;
  error?: CommandError;
};

type GetElementTreeResultMessage = {
  type: 'getElementTreeResult';
  id: string;
  payload?: ElementTreeData;
  error?: CommandError;
};

type FindElementResultMessage = {
  type: 'findElementResult';
  id: string;
  payload?: FindElementResult;
  error?: CommandError;
};

type TapResultMessage = {
  type: 'tapResult';
  id: string;
  payload?: TapResult;
  error?: CommandError;
};

type SetTextResultMessage = {
  type: 'setTextResult';
  id: string;
  payload?: SetTextResult;
  error?: CommandError;
};

type PressKeyResultMessage = {
  type: 'pressKeyResult';
  id: string;
  payload?: PressKeyResult;
  error?: CommandError;
};

type ScrollScreenResultMessage = {
  type: 'scrollScreenResult';
  id: string;
  payload?: ScrollResult;
  error?: CommandError;
};

type ScrollElementResultMessage = {
  type: 'scrollElementResult';
  id: string;
  payload?: ScrollResult;
  error?: CommandError;
};

type PerformActionsResultMessage = {
  type: 'performActionsResult';
  id: string;
  payload?: PerformActionsResult;
  error?: CommandError;
};

type OpenUrlResultMessage = {
  type: 'openUrlResult';
  id: string;
  payload?: OpenUrlResult;
  error?: CommandError;
};

type LaunchAppResultMessage = {
  type: 'launchAppResult';
  id: string;
  payload?: LaunchAppResult;
  error?: CommandError;
};

type TerminateAppResultMessage = {
  type: 'terminateAppResult';
  id: string;
  payload?: { packageName?: string };
  error?: CommandError;
};

type WatchAppResultMessage = {
  type: 'watchAppResult';
  id: string;
  payload?: { packageName?: string };
  error?: CommandError;
};

type MonitorAppResultMessage = {
  type: 'monitorAppResult';
  id: string;
  payload?: { packageName?: string };
  error?: CommandError;
};

type ListAppsResultMessage = {
  type: 'listAppsResult';
  id: string;
  payload?: { apps?: InstalledApp[] };
  error?: CommandError;
};

type UnwatchAppResultMessage = {
  type: 'unwatchAppResult';
  id: string;
  payload?: EmptyCommandResult;
  error?: CommandError;
};

type AppHangMessage = {
  type: 'appHang';
  execId: string;
  packageName: string;
  hang: Omit<AppHangInfo, 'packageName'>;
};

// A one-shot watch reports appExit and a monitor monitorExit.
type AppExitMessage = {
  type: 'appExit' | 'monitorExit';
  execId: string;
  packageName: string;
  reason: AppExitReason;
  crash?: AppCrashInfo;
  anr?: AppAnrInfo;
  logs?: string[];
};

type PlayOnMicrophoneResultMessage = {
  type: 'playOnMicrophoneResult';
  id: string;
  payload?: PlayOnMicrophoneResult;
  error?: CommandError;
};

// The server sends camera control results "flat": fields at the top level and
// `error` as a plain string, with no payload envelope.
type CameraControlResultMessage = {
  type: 'cameraControlResult';
  id: string;
  payload?: EmptyCommandResult;
  error?: string;
};

type SetWifiBandwidthResultMessage = {
  type: 'setWifiBandwidthResult';
  id: string;
  payload?: EmptyCommandResult;
  error?: CommandError;
};

// The server sends adb shell results "flat": stdout/stderr (base64) and
// exitCode at the top level, with `error` as a plain string.
type AdbShellResultMessage = {
  type: 'adbShellResult';
  id: string;
  stdout?: string;
  stderr?: string;
  exitCode?: number;
  truncated?: boolean;
  payload?: EmptyCommandResult;
  error?: string;
};

type StartVideoRecordingResultMessage = {
  type: 'startRecordingResult';
  id: string;
  payload?: EmptyCommandResult;
  error?: CommandError;
};

type StopVideoRecordingResultMessage = {
  type: 'stopRecordingResult';
  id: string;
  payload?: EmptyCommandResult;
  error?: CommandError;
};

type StartRecordingSessionResultMessage = {
  type: 'startRecordingSessionResult';
  id: string;
  payload?: { recordingId: string };
  error?: CommandError;
};

type StopRecordingSessionResultMessage = {
  type: 'stopRecordingSessionResult';
  id: string;
  payload?: { recordingId?: string };
  error?: CommandError;
};

type StartAppLogCaptureResultMessage = {
  type: 'startAppLogCaptureResult';
  id: string;
  payload?: EmptyCommandResult;
  error?: CommandError;
};

type StopAppLogCaptureResultMessage = {
  type: 'stopAppLogCaptureResult';
  id: string;
  payload?: EmptyCommandResult;
  error?: CommandError;
};

type StartEventCaptureResultMessage = {
  type: 'startEventCaptureResult';
  id: string;
  payload?: EmptyCommandResult;
  error?: CommandError;
};

type StopEventCaptureResultMessage = {
  type: 'stopEventCaptureResult';
  id: string;
  payload?: EmptyCommandResult;
  error?: CommandError;
};

type StartPerformanceCaptureResultMessage = {
  type: 'startPerformanceCaptureResult';
  id: string;
  payload?: EmptyCommandResult;
  error?: CommandError;
};

type StopPerformanceCaptureResultMessage = {
  type: 'stopPerformanceCaptureResult';
  id: string;
  payload?: EmptyCommandResult;
  error?: CommandError;
};

type KnownCommandResultMessage =
  | PerformActionsResultMessage
  | ScreenshotResultMessage
  | GetElementTreeResultMessage
  | FindElementResultMessage
  | TapResultMessage
  | SetTextResultMessage
  | PressKeyResultMessage
  | ScrollScreenResultMessage
  | ScrollElementResultMessage
  | OpenUrlResultMessage
  | LaunchAppResultMessage
  | TerminateAppResultMessage
  | WatchAppResultMessage
  | MonitorAppResultMessage
  | UnwatchAppResultMessage
  | ListAppsResultMessage
  | PlayOnMicrophoneResultMessage
  | CameraControlResultMessage
  | AdbShellResultMessage
  | SetWifiBandwidthResultMessage
  | StartRecordingSessionResultMessage
  | StopRecordingSessionResultMessage
  | StartVideoRecordingResultMessage
  | StopVideoRecordingResultMessage
  | StartAppLogCaptureResultMessage
  | StopAppLogCaptureResultMessage
  | StartEventCaptureResultMessage
  | StopEventCaptureResultMessage
  | StartPerformanceCaptureResultMessage
  | StopPerformanceCaptureResultMessage;

type ServerMessage =
  | ScreenshotResponse
  | ScreenshotErrorResponse
  | AssetResultResponse
  | KnownCommandResultMessage
  | { type: string; [key: string]: unknown };

type CommandRequestMap = {
  screenshot: {};
  getElementTree: AndroidElementTreeOptions;
  findElement: { selector: AndroidSelector; limit?: number };
  tap: AndroidElementTarget;
  setText: { text: string } & AndroidElementTarget;
  pressKey: { keyName?: string; key?: string; modifiers?: string[] };
  scrollScreen: { direction: ScrollDirection; amount?: number };
  scrollElement: AndroidElementTarget & { direction: ScrollDirection; amount?: number };
  openUrl: { url: string };
  performActions: { actions: PerformAction[] };
  launchApp: { packageName: string; mode?: LaunchAppMode; execId?: string; hangs?: boolean };
  terminateApp: { packageName: string };
  watchApp: { packageName: string; execId: string };
  monitorApp: { packageName: string; execId: string };
  unwatchApp: { execId: string };
  listApps: {};
  playOnMicrophone: { path: string; once?: boolean };
  cameraControl: { action: 'setSource'; source: 'video'; arg: string; loop?: boolean } | { action: 'reset' };
  adbShell: { command: string; timeoutMs?: number; envFromSecret?: Record<string, string> };
  setWifiBandwidth: WifiBandwidthOptions;
  startRecording: { quality?: RecordingQuality; persist?: boolean; ttlSeconds?: number };
  stopRecording: { upload?: { presignedUrl: string } };
  startRecordingSession: {
    quality?: RecordingQuality;
    persist?: boolean;
    ttlSeconds?: number;
    recordingId?: string;
  };
  stopRecordingSession: { recordingId?: string; upload?: { presignedUrl: string } };
  startAppLogCapture: { bundleId: string; persist?: boolean; ttlSeconds?: number };
  stopAppLogCapture: {};
  startEventCapture: { persist?: boolean; ttlSeconds?: number };
  stopEventCapture: {};
  startPerformanceCapture: { ttlSeconds?: number };
  stopPerformanceCapture: {};
};

type CommandResultMap = {
  screenshot: ScreenshotData;
  getElementTree: ElementTreeData;
  findElement: FindElementResult;
  tap: TapResult;
  setText: SetTextResult;
  pressKey: PressKeyResult;
  scrollScreen: ScrollResult;
  scrollElement: ScrollResult;
  openUrl: OpenUrlResult;
  performActions: PerformActionsResult;
  launchApp: LaunchAppResult;
  terminateApp: { packageName?: string };
  watchApp: { packageName?: string };
  monitorApp: { packageName?: string };
  unwatchApp: EmptyCommandResult;
  listApps: { apps?: InstalledApp[] };
  playOnMicrophone: PlayOnMicrophoneResult;
  cameraControl: EmptyCommandResult;
  adbShell: AdbShellResultMessage;
  setWifiBandwidth: EmptyCommandResult;
  startRecording: EmptyCommandResult;
  stopRecording: EmptyCommandResult;
  startRecordingSession: { recordingId: string };
  stopRecordingSession: { recordingId?: string };
  startAppLogCapture: EmptyCommandResult;
  stopAppLogCapture: EmptyCommandResult;
  startEventCapture: EmptyCommandResult;
  stopEventCapture: EmptyCommandResult;
  startPerformanceCapture: EmptyCommandResult;
  stopPerformanceCapture: EmptyCommandResult;
};

type PendingRequest<T> = {
  resolve: (value: T) => void;
  reject: (reason: Error) => void;
  timeout: NodeJS.Timeout;
};

/**
 * Creates a client for interacting with a Limbar instance
 * @param options Configuration options including webrtcUrl, token and log level
 * @returns An InstanceClient for controlling the instance
 */
export async function createInstanceClient(options: InstanceClientOptions): Promise<InstanceClient> {
  const endpointWebSocketUrl = deriveEndpointWebSocketUrl(options.apiUrl);
  const recordingApiUrl = options.apiUrl;
  const logLevel = options.logLevel ?? 'info';
  const maxReconnectAttempts = options.maxReconnectAttempts ?? 6;
  const reconnectDelay = options.reconnectDelay ?? 1000;
  const maxReconnectDelay = options.maxReconnectDelay ?? 30000;

  let ws: WebSocket | undefined = undefined;
  let connectionState: ConnectionState = 'connecting';
  let reconnectAttempts = 0;
  let reconnectTimeout: NodeJS.Timeout | undefined;
  let handshakeDeadline: NodeJS.Timeout | undefined;
  let intentionalDisconnect = false;
  let lastError: string | undefined;
  const pendingRequests: Map<string, PendingRequest<unknown>> = new Map();
  const pendingAssetRequests: Map<string, PendingRequest<void> & { url?: string }> = new Map();
  // Watches are keyed by execId. They intentionally survive transient WebSocket
  // reconnects. An appExit ends its watch; a monitorExit does not.
  const appWatches: Map<string, AppMonitorCallbacks> = new Map();

  const stateChangeCallbacks: Set<ConnectionStateCallback> = new Set();

  const logger = {
    debug: (...args: any[]) => {
      if (logLevel === 'debug') console.log('[Endpoint]', ...args);
    },
    info: (...args: any[]) => {
      if (logLevel === 'info' || logLevel === 'debug') console.log('[Endpoint]', ...args);
    },
    warn: (...args: any[]) => {
      if (logLevel === 'warn' || logLevel === 'info' || logLevel === 'debug')
        console.warn('[Endpoint]', ...args);
    },
    error: (...args: any[]) => {
      if (logLevel !== 'none') console.error('[Endpoint]', ...args);
    },
  };

  const updateConnectionState = (newState: ConnectionState): void => {
    if (connectionState !== newState) {
      connectionState = newState;
      logger.debug(`Connection state changed to: ${newState}`);
      stateChangeCallbacks.forEach((callback) => {
        try {
          callback(newState);
        } catch (err) {
          logger.error('Error in connection state callback:', err);
        }
      });
    }
  };

  const failPendingRequests = (reason: string): void => {
    pendingRequests.forEach((request) => {
      clearTimeout(request.timeout);
      request.reject(new Error(reason));
    });
    pendingRequests.clear();
    pendingAssetRequests.forEach((request) => {
      clearTimeout(request.timeout);
      request.reject(new Error(reason));
    });
    pendingAssetRequests.clear();
  };

  const cleanup = (): void => {
    if (reconnectTimeout) {
      clearTimeout(reconnectTimeout);
      reconnectTimeout = undefined;
    }
    clearTimeout(handshakeDeadline);
    if (pingInterval) {
      clearInterval(pingInterval);
      pingInterval = undefined;
    }
    if (ws) {
      ws.removeAllListeners();
      if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
        // A socket abandoned mid-handshake still reports its failure after the listeners are gone.
        ws.on('error', () => {});
        ws.close();
      }
      ws = undefined;
    }
  };

  let pingInterval: NodeJS.Timeout | undefined;
  let requestCounter = 0;
  const keepAliveSessionId =
    Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);

  return new Promise<InstanceClient>((resolveConnection, rejectConnection) => {
    let hasResolved = false;
    let retriedHandshake = false;

    const nextRequestId = (prefix: string): string => {
      requestCounter += 1;
      return `${prefix}-${Date.now()}-${requestCounter}`;
    };

    const resolvePendingRequest = <T>(id: string, value: T): void => {
      const request = pendingRequests.get(id) as PendingRequest<T> | undefined;
      if (!request) {
        logger.debug(`Received response for unknown/already-settled request: ${id}`);
        return;
      }
      clearTimeout(request.timeout);
      pendingRequests.delete(id);
      request.resolve(value);
    };

    const rejectPendingRequest = (id: string, error: Error): void => {
      const request = pendingRequests.get(id);
      if (!request) {
        logger.debug(`Received error for unknown/already-settled request: ${id}`);
        return;
      }
      clearTimeout(request.timeout);
      pendingRequests.delete(id);
      request.reject(error);
    };

    const extractErrorMessage = (message: ServerMessage): string | undefined => {
      if ('message' in message && typeof message.message === 'string') {
        return message.message;
      }
      // "Flat" results (e.g. cameraControlResult, playOnMicrophoneResult)
      // carry the error as a plain string instead of a CommandError object.
      if ('error' in message && typeof message.error === 'string' && message.error) {
        return message.error;
      }
      if ('error' in message && message.error && typeof message.error === 'object') {
        const obj = message.error as CommandError;
        if (typeof obj.message === 'string' && obj.message) {
          return obj.message;
        }
        if (typeof obj.code === 'string' && obj.code) {
          return obj.code;
        }
        // Presence of an error object itself is treated as failure, even if message/code are absent.
        return `Server returned ${String(message.type)} with an error payload but no error message/code`;
      }
      return undefined;
    };

    const isKnownCommandResultMessage = (message: ServerMessage): message is KnownCommandResultMessage => {
      if (!('type' in message) || typeof message.type !== 'string') {
        return false;
      }
      switch (message.type) {
        case 'screenshotResult':
        case 'getElementTreeResult':
        case 'findElementResult':
        case 'tapResult':
        case 'setTextResult':
        case 'pressKeyResult':
        case 'scrollScreenResult':
        case 'scrollElementResult':
        case 'openUrlResult':
        case 'performActionsResult':
        case 'launchAppResult':
        case 'terminateAppResult':
        case 'watchAppResult':
        case 'monitorAppResult':
        case 'unwatchAppResult':
        case 'listAppsResult':
        case 'playOnMicrophoneResult':
        case 'cameraControlResult':
        case 'adbShellResult':
        case 'setWifiBandwidthResult':
        case 'startRecordingSessionResult':
        case 'stopRecordingSessionResult':
        case 'startRecordingResult':
        case 'stopRecordingResult':
        case 'startAppLogCaptureResult':
        case 'stopAppLogCaptureResult':
        case 'startEventCaptureResult':
        case 'stopEventCaptureResult':
        case 'startPerformanceCaptureResult':
        case 'stopPerformanceCaptureResult':
          return 'id' in message && typeof message.id === 'string';
        default:
          return false;
      }
    };

    const sendRequest = async <K extends keyof CommandRequestMap>(
      type: K,
      params: CommandRequestMap[K],
      timeoutMs: number = 30000,
    ): Promise<CommandResultMap[K]> => {
      if (!ws || ws.readyState !== WebSocket.OPEN) {
        return Promise.reject(new Error('WebSocket is not connected or connection is not open.'));
      }
      const id = nextRequestId('ts-client');
      const command =
        Object.keys(params).length > 0 ? { type, id, ...params, payload: params } : { type, id };
      return new Promise<CommandResultMap[K]>((resolve, reject) => {
        const timeout = setTimeout(() => {
          if (pendingRequests.has(id)) {
            pendingRequests.delete(id);
            reject(new Error(`Request ${type} timed out`));
          }
        }, timeoutMs);
        pendingRequests.set(id, {
          resolve: (value: unknown) => resolve(value as CommandResultMap[K]),
          reject: (reason: Error) => reject(reason),
          timeout,
        });
        ws!.send(JSON.stringify(command), (err?: Error) => {
          if (err) {
            clearTimeout(timeout);
            pendingRequests.delete(id);
            reject(err);
          }
        });
      });
    };

    // Reconnection logic with exponential backoff
    const scheduleReconnect = (): void => {
      if (intentionalDisconnect) {
        logger.debug('Skipping reconnection (intentional disconnect)');
        return;
      }

      if (isNonRetryableError(lastError ?? '')) {
        logger.debug('Skipping reconnection (non-retryable error)');
        return;
      }

      if (reconnectAttempts >= maxReconnectAttempts) {
        logger.error(
          `Max reconnection attempts (${maxReconnectAttempts}) reached. Giving up.`,
          lastError ? `Last error: ${lastError}` : '',
        );
        updateConnectionState('disconnected');
        return;
      }

      const currentDelay = Math.min(reconnectDelay * Math.pow(2, reconnectAttempts), maxReconnectDelay);

      reconnectAttempts++;
      logger.debug(`Scheduling reconnection attempt ${reconnectAttempts} in ${currentDelay}ms...`);
      updateConnectionState('reconnecting');

      reconnectTimeout = setTimeout(() => {
        logger.debug(`Attempting to reconnect (attempt ${reconnectAttempts})...`);
        setupWebSocket();
      }, currentDelay);
    };

    const setupWebSocket = async (): Promise<void> => {
      cleanup();
      updateConnectionState('connecting');

      let serverAddress: string;
      try {
        serverAddress = `${endpointWebSocketUrl}?token=${await currentToken(options.token)}`;
      } catch (err) {
        if (intentionalDisconnect) return;
        // Not a refusal by the instance, even when its text reads like one.
        lastError = undefined;
        logger.error((err as Error).message);
        if (hasResolved) {
          scheduleReconnect();
        } else {
          updateConnectionState('disconnected');
          rejectConnection(err);
        }
        return;
      }
      if (intentionalDisconnect) return;

      const proxyAgent = nodeProxyTransport.getWebSocketAgent(serverAddress);
      let opened = false;
      let handshakeError: Error | undefined;
      const socket = new WebSocket(serverAddress, proxyAgent ? { agent: proxyAgent } : {});
      ws = socket;
      // Without a deadline, a peer that never answers holds the connect until the OS gives up.
      handshakeDeadline = setTimeout(() => {
        handshakeError = Object.assign(new Error('Opening handshake has timed out'), { code: 'ETIMEDOUT' });
        socket.terminate();
      }, HANDSHAKE_TIMEOUT_MS);

      ws.on('message', (data: Data) => {
        let message: ServerMessage;
        try {
          message = JSON.parse(data.toString());
        } catch (e) {
          logger.error({ data, error: e }, 'Failed to parse JSON message');
          return;
        }

        switch (message.type) {
          case 'screenshot': {
            if (!('dataUri' in message) || typeof message.dataUri !== 'string' || !('id' in message)) {
              logger.warn('Received invalid screenshot message:', message);
              break;
            }
            const screenshotMessage = message as ScreenshotResponse;
            logger.debug(`Received screenshot data URI for request ${screenshotMessage.id}.`);
            resolvePendingRequest<ScreenshotData>(screenshotMessage.id, {
              dataUri: screenshotMessage.dataUri,
            });
            break;
          }
          case 'appExit':
          case 'monitorExit': {
            const exitMessage = message as AppExitMessage;
            const { execId, packageName, reason } = exitMessage;
            if (typeof execId !== 'string' || typeof packageName !== 'string' || typeof reason !== 'string') {
              logger.warn(`Received malformed ${message.type} message:`, message);
              break;
            }
            const watch = appWatches.get(execId);
            if (!watch) {
              logger.debug(`Received ${message.type} for unknown or already handled execId: ${execId}`);
              break;
            }
            if (message.type === 'appExit') appWatches.delete(execId);
            const logs = Array.isArray(exitMessage.logs) ? exitMessage.logs.map(String) : [];
            const info: AppExitInfo = {
              packageName,
              reason,
              ...(exitMessage.crash ? { crash: exitMessage.crash } : {}),
              ...(exitMessage.anr ? { anr: exitMessage.anr } : {}),
            };
            void Promise.resolve()
              .then(() => watch.onExit?.(logs, info))
              .catch((error) => {
                logger.error(`Error in onExit callback for execId ${execId}:`, error);
              });
            break;
          }
          case 'appHang': {
            const { execId, packageName, hang } = message as AppHangMessage;
            if (typeof execId !== 'string' || typeof packageName !== 'string' || !hang) {
              logger.warn('Received malformed appHang message:', message);
              break;
            }
            const watch = appWatches.get(execId);
            void Promise.resolve()
              .then(() => watch?.onHang?.({ ...hang, packageName }))
              .catch((error) => {
                logger.error(`Error in onHang callback for execId ${execId}:`, error);
              });
            break;
          }
          case 'screenshotResult': {
            const resultMessage = message as ScreenshotResultMessage;
            const errorMessage = extractErrorMessage(resultMessage);
            if (errorMessage) {
              rejectPendingRequest(resultMessage.id, new Error(errorMessage));
              break;
            }
            const dataUri =
              typeof resultMessage.payload?.dataUri === 'string' ? resultMessage.payload.dataUri : '';
            if (!dataUri) {
              rejectPendingRequest(
                resultMessage.id,
                new Error('Received screenshotResult without payload.dataUri'),
              );
              break;
            }
            resolvePendingRequest<ScreenshotData>(resultMessage.id, { dataUri });
            break;
          }
          case 'screenshotError': {
            if (!('message' in message) || !('id' in message)) {
              logger.warn('Received invalid screenshot error message:', message);
              break;
            }
            const errorMessage = message as ScreenshotErrorResponse;
            logger.error(
              `Server reported an error capturing screenshot for request ${errorMessage.id}:`,
              errorMessage.message,
            );
            rejectPendingRequest(errorMessage.id, new Error(errorMessage.message));
            break;
          }
          case 'assetResult': {
            logger.debug('Received assetResult:', message);
            let id = message.id;
            // Old servers omit id. Only those replies may fall back to the oldest matching URL.
            if (id === undefined && typeof message.url === 'string') {
              id = [...pendingAssetRequests].find(([, request]) => request.url === message.url)?.[0];
            }
            const request = typeof id === 'string' ? pendingAssetRequests.get(id) : undefined;
            if (!request || typeof id !== 'string') {
              logger.warn('Received assetResult for an unknown or completed request');
              break;
            }
            pendingAssetRequests.delete(id);
            clearTimeout(request.timeout);
            if (message.result === 'success') {
              logger.debug('Asset result is success');
              request.resolve();
              break;
            }
            const assetErrorMessage =
              typeof message.message === 'string' && message.message ?
                message.message
              : `Asset processing failed: ${JSON.stringify(message)}`;
            logger.debug('Asset result is failure', assetErrorMessage);
            request.reject(new Error(assetErrorMessage));
            break;
          }
          default: {
            if (isKnownCommandResultMessage(message)) {
              const err = extractErrorMessage(message);
              if (err) {
                rejectPendingRequest(message.id, new Error(err));
              } else {
                resolvePendingRequest(message.id, message.payload ?? message);
              }
              break;
            }
            logger.warn(`Received unexpected message type: ${message.type}`);
            break;
          }
        }
      });

      ws.on('error', (err: Error) => {
        const errMessage = err.message;
        lastError = errMessage;
        logger.debug('WebSocket error:', errMessage);
        // ws reports a failed handshake with the socket already closing, so it settles on close.
        if (!opened) handshakeError ??= err;
      });

      ws.on('close', () => {
        clearTimeout(handshakeDeadline);
        if (pingInterval) {
          clearInterval(pingInterval);
          pingInterval = undefined;
        }

        const shouldReconnect =
          !intentionalDisconnect &&
          !isNonRetryableError(lastError ?? '') &&
          connectionState !== 'disconnected';
        updateConnectionState('disconnected');

        logger.debug('Disconnected from server.');

        failPendingRequests('Connection closed');

        if (!hasResolved) {
          // The first connect settles with the error that failed it. Only a transient failure
          // is retried, once; reconnect backoff is for a client that was already connected.
          const err = handshakeError ?? new Error('Connection closed before the client was ready');
          if (!retriedHandshake && maxReconnectAttempts > 0 && isTransientHandshakeError(err)) {
            retriedHandshake = true;
            updateConnectionState('reconnecting');
            reconnectTimeout = setTimeout(setupWebSocket, 100 + Math.floor(Math.random() * 151));
          } else {
            cleanup();
            rejectConnection(err);
          }
          return;
        }
        if (shouldReconnect) {
          scheduleReconnect();
        } else if (isNonRetryableError(lastError ?? '')) {
          logger.error(`Closing connection due to non-retryable error: ${lastError}`);
          cleanup();
          updateConnectionState('disconnected');
          failPendingRequests('Non-retryable error');
          logger.debug('Non-retryable error. Closing connection.');
        }
      });

      ws.on('open', () => {
        clearTimeout(handshakeDeadline);
        opened = true;
        logger.debug(`Connected to ${endpointWebSocketUrl}`);
        reconnectAttempts = 0;
        lastError = undefined;
        updateConnectionState('connected');

        pingInterval = setInterval(() => {
          if (ws && ws.readyState === WebSocket.OPEN) {
            (ws as any).ping();
          }
        }, 30_000);

        if (!hasResolved) {
          hasResolved = true;
          resolveConnection({
            screenshot,
            getElementTree,
            findElement,
            tap,
            setText,
            pressKey,
            scrollScreen,
            scrollElement,
            openUrl,
            performActions,
            launchApp,
            terminateApp,
            listApps,
            watchApp,
            monitorApp,
            playOnMicrophone,
            pushFile,
            pullFile,
            setCameraVideo,
            clearCameraVideo,
            adbShell,
            logcat,
            setWifiBandwidth,
            startRecordingSession,
            stopRecordingSession,
            startRecording,
            stopRecording,
            startAppLogCapture,
            stopAppLogCapture,
            startEventCapture,
            stopEventCapture,
            startPerformanceCapture,
            stopPerformanceCapture,
            streamAppLogCapture,
            streamEventCapture,
            streamPerformance: (handlers: PerformanceStreamHandlers) =>
              streamPerformance({ ...handlers, apiUrl: options.apiUrl, token: options.token }),
            memoryReport: (opts?: MemoryReportOptions) =>
              memoryReport({ ...opts, apiUrl: options.apiUrl, token: options.token }),
            heapDump: (localPath: string, opts?: HeapDumpOptions) =>
              heapDump(localPath, { ...opts, apiUrl: options.apiUrl, token: options.token }),
            streamBatteryEstimate: (handlers: BatteryStreamHandlers) =>
              streamBatteryEstimate({ ...handlers, apiUrl: options.apiUrl, token: options.token }),
            keepAlive,
            disconnect,
            startAdbTunnel,
            startTunnel,
            getTunnelStatus,
            stopTunnel,
            addCaCertificate,
            setBlockedDomains,
            getBlockedDomains,
            sendAsset,
            installAppByName: (assetName, timeoutMs) => sendAsset({ assetName }, timeoutMs),
            syncApp,
            getConnectionState,
            onConnectionStateChange,
          });
        }
      });
    };

    const screenshot = async (): Promise<ScreenshotData> => {
      return sendRequest('screenshot', {});
    };

    const getElementTree = async (options?: AndroidElementTreeOptions): Promise<ElementTreeData> => {
      const result = await sendRequest(
        'getElementTree',
        options ?? {},
        30_000 + (options?.waitForIdleTimeoutMs ?? 0),
      );
      return {
        xml: typeof result.xml === 'string' ? result.xml : '',
        nodes: Array.isArray(result.nodes) ? result.nodes : [],
      };
    };

    const findElement = async (selector: AndroidSelector, limit = 20): Promise<FindElementResult> => {
      const result = await sendRequest('findElement', { selector, limit });
      const elements = Array.isArray(result.elements) ? result.elements : [];
      return {
        elements,
        count: typeof result.count === 'number' ? result.count : elements.length,
      };
    };

    const tap = async (target: AndroidElementTarget): Promise<TapResult> => {
      const result = await sendRequest('tap', target);
      return {
        x: Number(result.x ?? 0),
        y: Number(result.y ?? 0),
      };
    };

    const setText = async (
      target: AndroidElementTarget | undefined,
      text: string,
    ): Promise<SetTextResult> => {
      const payload: CommandRequestMap['setText'] = { text };
      if (target?.selector) payload.selector = target.selector;
      if (typeof target?.x === 'number') payload.x = target.x;
      if (typeof target?.y === 'number') payload.y = target.y;
      const result = await sendRequest('setText', payload);
      return {
        textLength: Number(result.textLength ?? text.length),
      };
    };

    const pressKey = async (key: string, modifiers?: string[]): Promise<PressKeyResult> => {
      const payload: CommandRequestMap['pressKey'] = {
        keyName: key,
        ...(modifiers ? { modifiers } : {}),
      };
      const result = await sendRequest('pressKey', payload);
      return {
        key: typeof result.key === 'string' ? result.key : String(key),
      };
    };

    const scrollScreen = async (direction: ScrollDirection, amount = 6): Promise<ScrollResult> => {
      const result = await sendRequest('scrollScreen', { direction, amount });
      return result;
    };

    const scrollElement = async (
      target: AndroidElementTarget,
      direction: ScrollDirection,
      amount = 6,
    ): Promise<ScrollResult> => {
      const result = await sendRequest('scrollElement', {
        ...target,
        direction,
        amount,
      });
      return result;
    };

    const openUrl = async (url: string): Promise<OpenUrlResult> => {
      const result = await sendRequest('openUrl', { url });
      return {
        url: typeof result.url === 'string' ? result.url : url,
      };
    };

    const performActions = async (
      actions: PerformAction[],
      options?: { timeoutMs?: number },
    ): Promise<PerformActionsResult> => {
      // Waits make the batch arbitrarily long, so the timeout grows with it.
      const waitMs = actions.reduce((acc, a) => acc + (a.type === 'wait' ? Math.max(0, a.durationMs) : 0), 0);
      const timeoutMs = options?.timeoutMs ?? 30_000 + waitMs + actions.length * 2_000;
      const result = await sendRequest('performActions', { actions }, timeoutMs);
      return { results: result.results ?? [] };
    };

    /**
     * Registers an app's callbacks under a fresh execId, runs the request that carries it
     * (launchApp, watchApp or monitorApp), and unregisters them if the request fails so they
     * can never fire for a watch the server never accepted.
     */
    const withAppWatch = async <T>(
      idPrefix: string,
      callbacks: AppMonitorCallbacks,
      send: (execId: string) => Promise<T>,
    ): Promise<{ execId: string; result: T }> => {
      const execId = nextRequestId(idPrefix);
      appWatches.set(execId, callbacks);
      try {
        return { execId, result: await send(execId) };
      } catch (error) {
        appWatches.delete(execId);
        throw error;
      }
    };

    const launchApp = async (
      packageName: string,
      launchOptions: LaunchAppOptions = {},
    ): Promise<LaunchAppResult> => {
      const sendLaunch = (execId?: string) => {
        const request: CommandRequestMap['launchApp'] = { packageName };
        if (launchOptions.mode) request.mode = launchOptions.mode;
        if (execId) request.execId = execId;
        if (launchOptions.onHang) request.hangs = true;
        return sendRequest('launchApp', request, 60_000);
      };
      const { onExit, onHang } = launchOptions;
      const result =
        onExit || onHang ?
          (await withAppWatch('exec', { ...(onExit && { onExit }), ...(onHang && { onHang }) }, sendLaunch))
            .result
        : await sendLaunch();
      return {
        packageName: typeof result.packageName === 'string' ? result.packageName : packageName,
      };
    };

    const terminateApp = async (packageName: string): Promise<void> => {
      await sendRequest('terminateApp', { packageName });
    };

    const listApps = async (): Promise<InstalledApp[]> => {
      const result = await sendRequest('listApps', {});
      return result.apps ?? [];
    };

    const watchApp = async (packageName: string, onExit: LaunchAppExitCallback): Promise<AppWatch> => {
      const { execId } = await withAppWatch('watch', { onExit }, (execId) =>
        sendRequest('watchApp', { packageName, execId }),
      );
      return appWatch(execId);
    };

    const monitorApp = async (packageName: string, callbacks: AppMonitorCallbacks): Promise<AppWatch> => {
      const { execId } = await withAppWatch('monitor', callbacks, (execId) =>
        // Instances that predate monitors never answer, so the wait stays short.
        sendRequest('monitorApp', { packageName, execId }, 10_000),
      );
      return appWatch(execId);
    };

    const appWatch = (execId: string): AppWatch => ({
      execId,
      stop: async () => {
        appWatches.delete(execId);
        await sendRequest('unwatchApp', { execId });
      },
    });

    const playOnMicrophone = async (
      inputPath: string,
      microphoneOptions?: PlayOnMicrophoneOptions,
    ): Promise<PlayOnMicrophoneResult> => {
      if (!inputPath) {
        throw new Error('path must be a non-empty string');
      }
      return sendRequest('playOnMicrophone', {
        path: inputPath,
        ...(microphoneOptions?.once === undefined ? {} : { once: microphoneOptions.once }),
      });
    };

    const pushFile = async (filePath: string, destination?: string): Promise<string> => {
      const uploadUrl =
        destination === undefined ?
          `${options.apiUrl}/files`
        : `${options.apiUrl}/files?path=${encodeURIComponent(destination)}`;
      const authorization = await bearer(options.token);
      const fileStream = fs.createReadStream(filePath);
      // Node's fetch (undici) supports streaming request bodies but TS DOM types may not include
      // `duplex` and may not accept Node ReadStreams as BodyInit in some configs.
      const response = await nodeProxyTransport.fetch(uploadUrl, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/octet-stream',
          'Content-Length': fs.statSync(filePath).size.toString(),
          Authorization: authorization,
        },
        body: fileStream as any,
        duplex: 'half' as any,
      } as any);
      if (!response.ok) {
        const errorBody = await response.text();
        logger.debug(`Upload failed: ${response.status} ${errorBody}`);
        throw new Error(`Upload failed: ${response.status} ${errorBody}`);
      }
      const result = (await response.json()) as { path: string };
      return result.path;
    };

    const pullFile = async (remotePath: string, localPath: string): Promise<void> => {
      const downloadUrl = `${options.apiUrl}/files?path=${encodeURIComponent(remotePath)}`;
      // Streams to disk without buffering the whole file in memory.
      await downloadFileToLocalPath(downloadUrl, options.token, localPath);
    };

    const setCameraVideo = async (filePath: string, cameraOptions?: CameraVideoOptions): Promise<void> => {
      const remotePath = await pushFile(filePath);
      await sendRequest('cameraControl', {
        action: 'setSource',
        source: 'video',
        arg: remotePath,
        loop: cameraOptions?.loop ?? true,
      });
    };

    const clearCameraVideo = async (): Promise<void> => {
      await sendRequest('cameraControl', { action: 'reset' });
    };

    const adbShell = async (
      command: string,
      args: string[] = [],
      adbOptions?: AdbShellOptions,
    ): Promise<AdbShellResult> => {
      if (!command) {
        throw new Error('command must be a non-empty string');
      }
      const commandLine = quoteShellArgs([command, ...args]);
      const timeoutMs = adbOptions?.timeoutMs;
      // Wait a little longer than the device-side timeout so the server's own
      // error surfaces instead of a generic client timeout.
      const requestTimeoutMs = (timeoutMs ?? 30000) + 75000;
      const result = await sendRequest(
        'adbShell',
        {
          command: commandLine,
          ...(timeoutMs === undefined ? {} : { timeoutMs }),
          ...(adbOptions?.envFromSecret && { envFromSecret: adbOptions.envFromSecret }),
        },
        requestTimeoutMs,
      );
      const encoding = adbOptions?.encoding ?? 'utf8';
      return {
        stdout: Buffer.from(result.stdout ?? '', 'base64').toString(encoding),
        stderr: Buffer.from(result.stderr ?? '', 'base64').toString(encoding),
        exitCode: typeof result.exitCode === 'number' ? result.exitCode : -1,
        truncated: result.truncated === true,
      };
    };

    const logcat = (args: string[] = []): LogcatProcess => {
      return new LogcatProcess(options.apiUrl, options.token, args);
    };

    const setWifiBandwidth = async (bandwidthOptions: WifiBandwidthOptions): Promise<void> => {
      const request: CommandRequestMap['setWifiBandwidth'] = {};
      if (bandwidthOptions.downKbps !== undefined) {
        assertBandwidthKbps('downKbps', bandwidthOptions.downKbps);
        request.downKbps = bandwidthOptions.downKbps;
      }
      if (bandwidthOptions.upKbps !== undefined) {
        assertBandwidthKbps('upKbps', bandwidthOptions.upKbps);
        request.upKbps = bandwidthOptions.upKbps;
      }
      if (request.downKbps === undefined && request.upKbps === undefined) {
        throw new Error('setWifiBandwidth requires downKbps, upKbps, or both');
      }
      await sendRequest('setWifiBandwidth', request);
    };

    const recordingRequest = (recordingOptions?: RecordingOptions): CommandRequestMap['startRecording'] => {
      const request: CommandRequestMap['startRecording'] = {
        ...persistFields(recordingOptions?.persist),
      };
      if (recordingOptions?.quality !== undefined) {
        if (
          !Number.isInteger(recordingOptions.quality) ||
          recordingOptions.quality < 5 ||
          recordingOptions.quality > 10
        ) {
          throw new Error('quality must be one of: 5, 6, 7, 8, 9, 10');
        }
        request.quality = recordingOptions.quality;
      }
      return request;
    };

    const startRecording = async (recordingOptions?: RecordingOptions): Promise<void> => {
      await sendRequest('startRecording', recordingRequest(recordingOptions));
    };

    const startRecordingSession: InstanceClient['startRecordingSession'] = async (recordingOptions) => {
      if (recordingOptions?.recordingId !== undefined) assertRecordingId(recordingOptions.recordingId);
      const result = await sendRequest('startRecordingSession', {
        ...recordingRequest(recordingOptions),
        ...(recordingOptions?.recordingId !== undefined ? { recordingId: recordingOptions.recordingId } : {}),
      });
      assertRecordingId(result.recordingId);
      return result.recordingId;
    };

    const stopRecordingSession = async (
      recordingId?: string,
      saveTo: RecordingDestination = {},
    ): Promise<string> => {
      if (recordingId !== undefined) assertRecordingId(recordingId);
      const request: CommandRequestMap['stopRecordingSession'] = {};
      if (recordingId !== undefined) request.recordingId = recordingId;
      if (saveTo.presignedUrl) {
        request.upload = { presignedUrl: saveTo.presignedUrl };
      }
      const result = await sendRequest('stopRecordingSession', request, 180_000);
      const stoppedId = result.recordingId ?? recordingId;
      if (stoppedId === undefined) throw new Error('Runtime did not return the stopped recordingId');
      const legacy = recordingId === undefined && stoppedId === 'legacy:recording';
      if (!legacy) assertRecordingId(stoppedId);
      const downloadUrl = buildDownloadUrl(recordingApiUrl, legacy ? undefined : stoppedId);
      if (saveTo.localPath) {
        await downloadFileToLocalPath(downloadUrl, options.token, saveTo.localPath);
      }
      return downloadUrl;
    };

    const stopRecording = async (saveTo: RecordingDestination): Promise<string> => {
      const request: CommandRequestMap['stopRecording'] = {};
      if (saveTo.presignedUrl) {
        request.upload = { presignedUrl: saveTo.presignedUrl };
      }
      await sendRequest('stopRecording', request);
      const downloadUrl = buildDownloadUrl(recordingApiUrl);
      if (saveTo.localPath) {
        await downloadFileToLocalPath(downloadUrl, options.token, saveTo.localPath);
      }
      return downloadUrl;
    };

    const startAppLogCapture = async (captureOptions: {
      bundleId: string;
      persist?: PersistOption;
    }): Promise<void> => {
      if (!captureOptions.bundleId) {
        throw new Error('bundleId must be a non-empty string');
      }
      await sendRequest('startAppLogCapture', {
        bundleId: captureOptions.bundleId,
        ...persistFields(captureOptions.persist),
      });
    };

    const stopAppLogCapture = async (): Promise<void> => {
      await sendRequest('stopAppLogCapture', {});
    };

    const startEventCapture = async (captureOptions?: { persist?: PersistOption }): Promise<void> => {
      await sendRequest('startEventCapture', { ...persistFields(captureOptions?.persist) });
    };

    const stopEventCapture = async (): Promise<void> => {
      await sendRequest('stopEventCapture', {});
    };

    const startPerformanceCapture = async (captureOptions?: { ttlSeconds?: number }): Promise<void> => {
      await sendRequest('startPerformanceCapture', ttlFields(captureOptions?.ttlSeconds));
    };

    // The stop answers once the capture is uploaded, which grows with its length, as on iOS.
    const stopPerformanceCapture = async (): Promise<void> => {
      await sendRequest('stopPerformanceCapture', {}, 300_000);
    };

    const streamAppLogCapture = (handlers: {
      onLine: (line: SessionLogLine) => void;
      onError?: (error: Error) => void;
    }): (() => void) =>
      streamSessionEntries<SessionLogLine>({
        url: `${options.apiUrl}/session/applogs/events`,
        token: options.token,
        onEntry: handlers.onLine,
        onError: handlers.onError,
      });

    const streamEventCapture = (handlers: {
      onEvent: (event: SessionEvent) => void;
      onError?: (error: Error) => void;
    }): (() => void) =>
      streamSessionEntries<SessionEvent>({
        url: `${options.apiUrl}/session/events/events`,
        token: options.token,
        onEntry: handlers.onEvent,
        onError: handlers.onError,
      });

    const keepAlive = (): void => {
      if (!ws || ws.readyState !== WebSocket.OPEN) {
        return;
      }
      ws.send(
        JSON.stringify({
          type: 'keepAlive',
          sessionId: keepAliveSessionId,
        }),
      );
    };

    const disconnect = (): void => {
      intentionalDisconnect = true;
      cleanup();
      updateConnectionState('disconnected');
      failPendingRequests('Intentional disconnect');
      logger.debug('Intentionally disconnected from WebSocket.');
    };

    const getConnectionState = (): ConnectionState => {
      return connectionState;
    };

    const onConnectionStateChange = (callback: ConnectionStateCallback): (() => void) => {
      stateChangeCallbacks.add(callback);
      return () => {
        stateChangeCallbacks.delete(callback);
      };
    };

    /**
     * Opens a WebSocket TCP proxy for the ADB port and connects the local adb
     * client to it.
     */
    const startAdbTunnel = async (): Promise<Tunnel> => {
      if (!options.adbUrl) {
        throw new Error('adbUrl is required to start an ADB tunnel.');
      }
      const tunnel = await startTcpTunnel(options.adbUrl, options.token, '127.0.0.1', 0, {
        maxReconnectAttempts,
        reconnectDelay,
        maxReconnectDelay,
        logLevel,
      });
      try {
        await new Promise<void>((resolve, reject) => {
          execFile(
            options.adbPath ?? 'adb',
            ['connect', `${tunnel.address.address}:${tunnel.address.port}`],
            (err) => {
              if (err) return reject(err);
              resolve();
            },
          );
        });
        logger.debug(`ADB connected on ${tunnel.address.address}`);
      } catch (err) {
        tunnel.close();
        throw err;
      }
      return tunnel;
    };

    const requireAdbUrl = (action = 'manage a destination tunnel'): string => {
      if (!options.adbUrl) {
        throw new Error(`adbUrl is required to ${action}.`);
      }
      return options.adbUrl;
    };

    const startTunnel = async (tunnelOptions: DestinationTunnelOptions): Promise<DestinationTunnel> => {
      return startDestinationTcpTunnel(
        deriveDestinationTunnelURL(requireAdbUrl()),
        options.token,
        destinationTunnelDialOptions(tunnelOptions, logLevel),
      );
    };

    const getTunnelStatus = async (): Promise<DestinationTunnelStatus> => {
      return getDestinationTunnelStatus(requireAdbUrl(), options.token);
    };

    const stopTunnel = async (tunnelId: string): Promise<void> => {
      await stopDestinationTunnel(requireAdbUrl(), options.token, tunnelId);
    };

    const addCaCertificate = (pem: string): Promise<TrustedCaCertificate> =>
      addTrustedCaCertificate(requireAdbUrl('add a CA certificate'), options.token, pem);

    const setBlockedDomains = (domains: string[]): Promise<string[]> =>
      requestBlockedDomains(androidBlockedDomainsUrl(requireAdbUrl('block domains')), options.token, domains);

    const getBlockedDomains = (): Promise<string[]> =>
      requestBlockedDomains(androidBlockedDomainsUrl(requireAdbUrl('read blocked domains')), options.token);

    const sendAsset = async (source: AssetSource, timeoutMs?: number): Promise<void> => {
      if (!ws || ws.readyState !== WebSocket.OPEN) {
        return Promise.reject(new Error('WebSocket is not connected or connection is not open.'));
      }
      const fields = assetSourceFields(source);
      const id = crypto.randomUUID();
      const assetRequest: AssetRequest = { type: 'asset', ...fields, id };
      return new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => {
          if (pendingAssetRequests.delete(id)) {
            reject(new Error(`Request asset timed out for id: ${id}`));
          }
        }, timeoutMs ?? 120_000);
        pendingAssetRequests.set(id, {
          resolve,
          reject,
          timeout,
          ...('url' in fields && { url: fields.url }),
        });
        ws!.send(JSON.stringify(assetRequest), (err?: Error) => {
          if (err) {
            clearTimeout(timeout);
            pendingAssetRequests.delete(id);
            logger.error('Failed to send asset request:', err);
            reject(err);
          }
        });
      });
    };

    const syncApp: InstanceClient['syncApp'] = async (apkPath, syncOpts) => {
      const resolvedPath = path.resolve(apkPath);
      await assertApkFile(resolvedPath);
      const fileName = path.basename(resolvedPath);
      const hash = crypto.createHash('sha1').update(resolvedPath).digest('hex').slice(0, 8);
      const cacheKey = `limsync-cache-android-${fileName}-${hash}`;
      const basisCacheDir = syncOpts?.basisCacheDir ?? path.join(os.tmpdir(), cacheKey);
      const syncLog: FolderSyncOptions['log'] = (level, msg) => {
        switch (level) {
          case 'debug':
            logger.debug(msg);
            break;
          case 'info':
            logger.info(msg);
            break;
          case 'warn':
            logger.warn(msg);
            break;
          case 'error':
            logger.error(msg);
            break;
          default:
            logger.info(msg);
        }
      };
      await fs.promises.mkdir(basisCacheDir, { recursive: true });
      await bootstrapAndroidBasisCache(
        resolvedPath,
        basisCacheDir,
        options.apiUrl,
        options.token,
        syncLog,
        syncOpts?.onBasisDownloadProgress,
      );
      return await syncFolder(resolvedPath, {
        apiUrl: options.apiUrl,
        token: options.token,
        udid: cacheKey,
        basisCacheDir,
        install: syncOpts?.install ?? true,
        launchMode: syncOpts?.launchMode ?? 'ForegroundIfRunning',
        watch: syncOpts?.watch ?? false,
        ignoreFn: () => false,
        log: syncLog,
        compression: 'identity',
        ...(syncOpts?.onSyncComplete ? { onSyncComplete: syncOpts.onSyncComplete } : {}),
      });
    };

    // Start the initial connection
    setupWebSocket().catch(rejectConnection);
  });
}
