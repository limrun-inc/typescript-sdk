import { LogStream } from '../log-stream';
import { assetSourceFields, type AssetSource } from '../internal/asset-source';
import {
  openSignalingTransport,
  type ConnectionState,
  type ConnectionStateCallback,
  type SignalingMessage,
} from '../internal/signaling-transport';
import { instanceToken } from '../instance-token';
import { startTcpTunnel, type TcpTunnelOptions, type Tunnel } from '../tunnel';
import { type ExecChildProcess } from '../exec-client';
import {
  createBuildRun,
  createDaemonLogger,
  type BuildRunOptions,
  type LogLevel,
} from './daemon-client-shared';
import { MacosInstances, type MacosInstance, type MacosInstanceCreateParams } from './macos-instances';
import {
  destinationTunnelDialOptions,
  startDestinationTcpTunnel,
  type DestinationTcpTunnel,
  type DestinationTunnelStartOptions,
} from '../destination-tunnel-dialer';
import { APIPromise } from '../core/api-promise';
import { RequestOptions } from '../internal/request-options';
import { path } from '../internal/utils/path';
import { downloadFileToLocalPath } from '../internal/download-file';
import { persistFields, ttlFields, type PersistOption } from '../internal/persist-option';
import { streamSessionEntries } from '../internal/session-stream';
import { postTrustedCaCertificate, type TrustedCaCertificate } from '../internal/trusted-ca';
import {
  type PerformanceSample,
  type SessionArtifact,
  type SessionArtifactKind,
  type SessionEvent,
  type SessionLogLine,
} from './session-artifacts';
import {
  getDestinationTunnelStatus,
  stopDestinationTunnel,
  type DestinationTunnelStatus,
} from '../internal/destination-tunnel-management';
import { deriveDestinationTunnelURL } from '../internal/destination-tunnel-url';
import { syncFolder as syncFolderImpl, type FolderSyncOptions } from '../folder-sync';
import { createIgnoreFn } from '../folder-sync-ignore';
import { deriveBasisCache, type SyncResult } from './daemon-client-shared';
import {
  pullQuery,
  pullTarget,
  pullToLocalPath,
  pushFile as pushLocalFile,
  type PullResult,
} from '../internal/file-transfer';
import { nodeProxyTransport } from '../internal/proxy-transport';
import {
  EGRESS_HEADERS_LABEL,
  egressHeadersLabelValue,
  putEgressHeaders,
  putEgressHeadersWithRetry,
} from '../internal/egress-headers';
import { LimrunError } from '../core/error';
import type { ClientOptions, Limrun } from '../client';
import type { Fetch } from '../internal/builtin-types';
import { loggerFor } from '../internal/utils/log';
import nodePath from 'path';
import { createHash } from 'crypto';

export type { PullResult } from '../internal/file-transfer';

export type MacosCreateClientParams = { logLevel?: LogLevel } & (
  | { instance: MacosInstance }
  | { apiUrl: string; token: string }
);

/**
 * Options of {@link MacosClient.startTunnel}, as on iOS and Android: inspection is on and bodies
 * are off unless `inspection` says otherwise.
 */
export type MacosTunnelOptions = DestinationTunnelStartOptions;

/** Options of {@link MacosClient.startRecording}. */
export interface MacosRecordingOptions {
  /** The recording's ID, `[a-z0-9][a-z0-9_-]{0,63}`. Generated when omitted; never reused. */
  recordingId?: string;
  /** Encoder quality from 5 to 10; the server default is 5. */
  quality?: number;
  /** Upload the recording to Limrun's bucket when it stops; list it with `listRecordings`. */
  persist?: PersistOption;
  /** Record the guest's speaker beside the screen. Defaults to true. */
  audio?: boolean;
}

/** Where a stopped recording goes, besides the instance's own download URL. */
export interface MacosRecordingDestination {
  /** An HTTPS presigned PUT URL the instance uploads the MP4 to before the stop resolves. */
  presignedUrl?: string;
  /** A local path this client downloads the MP4 to. */
  localPath?: string;
}

/** Handlers of a live stream. `onError` fires at most once, and the stream is then closed. */
/**
 * How {@link MacosClient.launchApp} treats an app that already runs: `ForegroundIfRunning` brings
 * it to the front, `RelaunchIfRunning` stops it and starts it anew.
 */
export type MacosLaunchMode = 'ForegroundIfRunning' | 'RelaunchIfRunning';

export interface MacosLaunchAppOptions {
  /** Defaults to `ForegroundIfRunning`. */
  mode?: MacosLaunchMode;
  /** Command-line arguments for the app. */
  arguments?: string[];
  /** Environment variables for the app. */
  env?: Record<string, string>;
}

export interface MacosInstallAppOptions {
  /** The archive's MD5. The instance checks the download against it. */
  md5?: string;
  /**
   * Opens the app once installed. Omit it to install the app closed, for example to launch it with
   * {@link MacosClient.launchApp} and its own environment. A copy that runs stops while the new
   * one installs, so either mode starts the new copy.
   */
  launchMode?: MacosLaunchMode;
  /** Defaults to 10 minutes: the instance downloads the whole archive first. */
  timeoutMs?: number;
}

export interface MacosInstallAppResult {
  /** Bundle ID of the installed app. */
  bundleId: string;
  /** The supplied URL, when installed from one. */
  url?: string;
  /** The supplied asset name, when installed from one. */
  assetName?: string;
}

/** One app of {@link MacosClient.listApps}, in the fields iOS's listApps returns. */
export interface MacosInstalledApp {
  bundleId: string;
  name: string;
  /** `system` for an app macOS ships, `user` for one installed in the guest. */
  installType: 'system' | 'user';
  /** Present while the app runs. */
  pid?: number;
  /** App icon as a base64-encoded 64px PNG; absent when the guest has no icon file for it. */
  icon?: string;
  /** When a user app arrived, as epoch milliseconds; absent for system apps. */
  installedAt?: number;
}

export interface MacosLaunchAppResult {
  bundleId: string;
  pid: number;
  /** False when the app already ran and was brought to the front. */
  launched: boolean;
}

export interface MacosStreamHandlers<T> {
  onEntry: (entry: T) => void;
  /** Called once the entries the instance replays on connect have all arrived. */
  onReplayed?: () => void;
  onError?: (error: Error) => void;
}

/** A point on the screen, in pixels of `screenshot()`, from the top-left corner. */
export interface MacosPoint {
  x: number;
  y: number;
}

/** Modifier keys held while a key is pressed. */
export type MacosModifier = 'shift' | 'control' | 'option' | 'command';

/** Options of {@link MacosClient.sync}. */
export interface MacosSyncOptions {
  /**
   * The guest folder the local folder syncs into: absolute, or relative to the guest user's
   * home. Defaults to the local folder's name in the home, `~/<local folder name>`.
   */
  destination?: string;
  /** Keep watching the local folder and sync each change. Defaults to false. */
  watch?: boolean;
  /**
   * Directory for the client-side sync cache, which keeps a folder per destination inside it.
   * Defaults to one under the OS temp directory.
   */
  basisCacheDir?: string;
  /**
   * Predicate for paths to leave out, on top of the folder's .gitignore files. Called with the
   * path relative to the folder, forward slashes, and a trailing '/' for folders.
   */
  ignore?: (relativePath: string) => boolean;
  /** Predicate for paths to sync that .gitignore would leave out, with `ignore`'s convention. */
  include?: (relativePath: string) => boolean;
  /** Called after every successful sync, including watch-triggered ones. */
  onSyncComplete?: FolderSyncOptions['onSyncComplete'];
}

/** What {@link MacosClient.sync} did. */
export interface MacosSyncResult extends SyncResult {
  /** The guest folder the files went to, as it was sent. */
  destination: string;
}

/** One entry of {@link MacosClient.listFiles}. */
export interface MacosFileEntry {
  name: string;
  /** The listed path joined with `name`, in the form it was asked; usable with pull and deleteFile. */
  path: string;
  isDirectory: boolean;
  /** Size in bytes of a regular file. */
  size?: number;
}

/** A macOS instance's own outbound traffic settings, given in `spec.egress` at create. */
export interface MacosEgress {
  /** Headers the instance adds to its own requests to the named domains, with no tunnel. */
  headers?: MacosEgressHeaders;
}

/**
 * Domains whose requests from a macOS instance carry headers, next to `Limrun-Instance-Id`,
 * with no tunnel, and those headers. Given in `spec.egress.headers` at create, or to
 * {@link MacosClient.setEgressHeaders} on a running instance.
 */
export interface MacosEgressHeaders {
  /** Exact names such as `api.example.com`, or `*.` wildcards that cover subdomains only. */
  domains: string[];
  /** Header values, by name. They stay in the instance's memory, never stored with it. */
  values?: { [name: string]: string };
  /**
   * Header names mapped to secret TIDs or `name/<exact-name>`, which the instance reads with
   * its role, so grant it `secret:<target>:read`.
   */
  fromSecret?: { [name: string]: string };
}

/** The egress headers the instance applied; never a secret's value. */
export interface MacosEgressHeadersResult {
  domains: string[];
  values: { [name: string]: string };
  fromSecret: { [name: string]: string };
}

/** Where the guest's SSH server can be reached once {@link MacosClient.enableSsh} returns. */
export interface MacosSshAccess {
  /** The guest account the key logs in as. */
  user: string;
  /** The guest port sshd listens on; forward a local port to it with `startPortForward`. */
  port: number;
}

/**
 * MacosClient works inside a running macOS instance: it runs shell commands
 * as the guest's user, forwards local ports into the guest, and drives the
 * screen with the mouse and keyboard.
 *
 * Commands go over the instance's signaling WebSocket, as on iOS, which the client opens when it
 * is created and keeps open, reconnecting when it drops. Call {@link disconnect} when done.
 */
export interface MacosClient {
  /** Close the signaling WebSocket. Pending commands fail. */
  disconnect(): void;

  /** Send an application-level keepAlive message on the signaling WebSocket. */
  keepAlive(): void;

  /** The signaling WebSocket's connection state. */
  getConnectionState(): ConnectionState;

  /** Register a callback for connection state changes. Returns a function that unregisters it. */
  onConnectionStateChange(callback: ConnectionStateCallback): () => void;

  /**
   * Run a shell command line as the guest's user, in its login session, with
   * a login shell's PATH. `cwd` is relative to the user's home directory.
   * Output streams on `stdout` and `stderr`; the promise resolves with the
   * exit code. `kill()` ends the command and everything it started.
   */
  run(commandLine: string, options?: BuildRunOptions): ExecChildProcess;

  /**
   * Turn on the guest's SSH server and let `publicKey` (one OpenSSH public key
   * line) log in. Password logins stay off. Reach the server with
   * `startPortForward(localPort, access.port)`.
   */
  enableSsh(publicKey: string): Promise<MacosSshAccess>;

  /**
   * Set the domains whose requests from the instance carry headers, next to
   * `Limrun-Instance-Id`, with no tunnel, and those headers: values, and secret references
   * the instance reads with its role. Each call replaces the whole set. Values stay in the
   * instance's memory, never stored with it, and a name may not be both a value and a
   * secret. The guest's network answers those domains itself and decrypts their HTTPS with
   * a certificate authority the guest trusts, so an app that pins certificates cannot reach
   * them; a tunnel's domain takes precedence. Needs a full-control token. The first call
   * can take over a minute while the guest trusts the inspection CA.
   *
   * A refused set fails with status 400, a secret that can never be read with 503, and a
   * secret read that may pass on retry with 502.
   */
  setEgressHeaders(set: MacosEgressHeaders): Promise<MacosEgressHeadersResult>;

  /**
   * Accept TCP connections on `localPort` (on 127.0.0.1 unless `hostname` is
   * given) and carry each one to `remotePort` inside the guest.
   */
  startPortForward(
    localPort: number,
    remotePort: number,
    options?: TcpTunnelOptions & { hostname?: string },
  ): Promise<Tunnel>;

  /**
   * Upload a local folder into the guest and keep it in step: the first sync sends every file,
   * later ones only what changed, as xdelta3 patches where that is smaller. Files the local
   * folder no longer has are removed from the guest folder; files created in the guest folder
   * are left alone. The folder's .gitignore files apply. What lands belongs to the guest user, so
   * `run(..., { cwd: destination })` builds in it, and a disk snapshot keeps it.
   */
  sync(localFolder: string, options?: MacosSyncOptions): Promise<MacosSyncResult>;

  /**
   * Upload a local file to a guest path, absolute or relative to the guest user's home. Parent
   * folders are created and a file already there is replaced. Resolves with the absolute path.
   */
  pushFile(localPath: string, remotePath: string): Promise<string>;

  /**
   * Download a guest file or folder to `localPath`; a folder is unpacked there, merging with
   * what is already there. When `localPath` is an existing folder, the file or folder lands
   * inside it under the remote's name. Defaults to the remote's name in the current directory.
   */
  pull(remotePath: string, localPath?: string): Promise<PullResult>;

  /** List a guest folder, the guest user's home when `path` is omitted. Links are not followed. */
  listFiles(path?: string): Promise<MacosFileEntry[]>;

  /** Delete a guest file, or a folder with everything in it. */
  deleteFile(path: string): Promise<void>;

  /** A JPEG of the screen. Its pixels are the coordinates the input methods take. */
  screenshot(): Promise<Buffer>;

  /** Click at a point. */
  tap(point: MacosPoint, options?: { button?: 'left' | 'right' }): Promise<void>;

  /** Type text with key presses on the US layout. */
  typeText(text: string): Promise<void>;

  /**
   * Press one key, such as `enter`, `tab`, `escape`, `up`, `f5` or `a`, while
   * holding the given modifiers.
   */
  pressKey(key: string, modifiers?: MacosModifier[]): Promise<void>;

  /**
   * Scroll by `dy` (positive scrolls down) and `dx` (positive scrolls right)
   * pixels over the point, or wherever the pointer is when none is given.
   */
  scroll(options: { dx?: number; dy?: number; at?: MacosPoint }): Promise<void>;

  /** Press at `from`, move to `to` over `durationMs`, and release. */
  drag(from: MacosPoint, to: MacosPoint, options?: { durationMs?: number }): Promise<void>;

  /**
   * Restore a disk snapshot into the guest and set the key the instance saves under when it
   * terminates. A snapshot is an asset of kind `MacOSSnapshot`, so the instance's role needs read
   * on the restore keys' asset names, and create, upload and update on `key`'s.
   *
   * Each restore key is tried in order: its exact name first, then the newest asset whose name
   * starts with it, skipping snapshots saved on another macOS build. Without `restoreKeys`,
   * `key` is restored. Without either, nothing is restored. Call it once the instance is ready
   * and before using the guest; asking again joins the restore already running. Resolves with the
   * final progress event; `onProgress` sees every event, with byte counts while downloading.
   */
  restoreSnapshot(options: MacosSnapshotRestoreOptions): Promise<MacosSnapshotProgress>;

  /**
   * Let code in the guest reach destinations on this machine through a destination tunnel, as on
   * an iOS simulator. `localhost:port` and `IPv4:port` selectors are reached at those addresses in
   * the guest; domain selectors are resolved in the guest to addresses the tunnel serves and
   * dialed from this machine. One tunnel serves an instance at a time.
   */
  startTunnel(options: MacosTunnelOptions): Promise<DestinationTcpTunnel>;

  /** The instance's tunnel, if one is active. */
  getTunnelStatus(): Promise<DestinationTunnelStatus>;

  /** Stop the tunnel with this ID; another tunnel that replaced it keeps running. */
  stopTunnel(tunnelId: string): Promise<void>;

  /**
   * Trust a PEM-encoded CA certificate system-wide in the guest, for example the CA of an
   * intercepting proxy you record traffic with. macOS asks an administrator to confirm a new
   * trusted root, so the instance answers that dialog itself and it shows on the screen for a
   * few seconds. Adding a certificate the guest already trusts changes nothing.
   */
  addCaCertificate(pem: string): Promise<TrustedCaCertificate>;

  /**
   * Start recording the screen and return the recording's ID. Up to eight recordings may be
   * active or uploading at once.
   */
  startRecording(options?: MacosRecordingOptions): Promise<string>;

  /**
   * Stop a recording, or the latest active one when `recordingId` is omitted, and return its
   * download URL, which takes the instance token and lasts while the instance runs.
   */
  stopRecording(recordingId?: string, saveTo?: MacosRecordingDestination): Promise<string>;

  /**
   * Start recording the guest's speaker alone, into a 48 kHz mono 16-bit WAV file, and return
   * the recording's ID. Up to eight speaker recordings may run at once. IDs are never reused.
   */
  startSpeakerRecording(options?: { recordingId?: string }): Promise<string>;

  /**
   * Stop a speaker recording, or the latest one when `recordingId` is omitted, and return its
   * download URL, which takes the instance token and lasts while the instance runs. With
   * `saveTo.localPath`, the client also downloads the WAV file there.
   */
  stopSpeakerRecording(recordingId?: string, saveTo?: { localPath?: string }): Promise<string>;

  /**
   * The apps the guest user can open: those in /Applications, /System/Applications and the user's
   * Applications folder, and any launched from elsewhere. Running apps carry their pid.
   */
  listApps(): Promise<MacosInstalledApp[]>;

  /**
   * Launch an app by bundle ID (`com.example.app`), name (`TextEdit`) or path
   * (`/Applications/Safari.app`) and bring it to the front. An app launched this way has its
   * stdout and stderr in its app log; one started any other way writes them nowhere. Arguments
   * and environment apply only when the app starts, not when it already runs.
   */
  launchApp(app: string, options?: MacosLaunchAppOptions): Promise<MacosLaunchAppResult>;

  /**
   * Install a Mac app into the guest user's ~/Applications from a tar.gz or zip of one `.app`
   * bundle, such as the asset `lim xcode build --sdk macosx --upload` publishes. The source is a
   * URL, or `{ assetName }`, which the instance resolves with its role's asset read permission.
   */
  installApp(source: AssetSource, options?: MacosInstallAppOptions): Promise<MacosInstallAppResult>;

  /** Install an app by exact asset name using the instance role. */
  installAppByName(assetName: string, options?: MacosInstallAppOptions): Promise<MacosInstallAppResult>;

  /** Stop every process of an app. Succeeds when the app is not running. */
  terminateApp(bundleId: string): Promise<void>;

  /**
   * The last `lines` lines of an app's log: its stdout and stderr when it was started with
   * {@link launchApp}, and what it wrote to the unified log in the past hour, in time order.
   * For an app that is not Apple's, Apple's frameworks' messages are left out.
   */
  appLogTail(bundleId: string, lines: number): Promise<string>;

  /**
   * Follow an app's log, as {@link appLogTail} reads it, one line per `onEntry`. Returns a
   * function that stops it.
   */
  streamAppLog(bundleId: string, handlers: MacosStreamHandlers<string>): () => void;

  /**
   * Start capturing an app's logs. One app log capture runs at a time. With `persist`, the
   * capture is uploaded to Limrun's bucket when it stops or the instance terminates; list it
   * with `macosInstances.listAppLogs`.
   */
  startAppLogCapture(options: { bundleId: string; persist?: PersistOption }): Promise<void>;

  /** Stop the active app log capture. */
  stopAppLogCapture(): Promise<void>;

  /**
   * Start capturing the coalesced event log of clicks, scrolls and keys sent to the screen.
   * Typing is logged as a count of characters, never their content.
   */
  startEventCapture(options?: { persist?: PersistOption }): Promise<void>;

  /** Stop the active event capture. */
  stopEventCapture(): Promise<void>;

  /**
   * Start saving the running apps' performance samples. The capture always persists, kept for
   * `ttlSeconds` (server default 72h); list it with `macosInstances.listPerformanceCaptures`.
   */
  startPerformanceCapture(options?: { ttlSeconds?: number }): Promise<void>;

  /** Stop the active performance capture and upload it. */
  stopPerformanceCapture(): Promise<void>;

  /**
   * Tail the live app log capture. On connect the instance replays its recent lines, and a
   * dropped connection resumes where it left off. Returns a function that closes it.
   */
  streamAppLogCapture(handlers: MacosStreamHandlers<SessionLogLine>): () => void;

  /** Tail the live event capture, with {@link streamAppLogCapture}'s semantics. */
  streamEventCapture(handlers: MacosStreamHandlers<SessionEvent>): () => void;

  /**
   * Tail the running apps' CPU, memory, thread and disk samples, about once a second; no
   * capture is needed. On connect the instance replays its recent samples.
   */
  streamPerformance(handlers: MacosStreamHandlers<PerformanceSample>): () => void;
}

export interface MacosSnapshotRestoreOptions {
  /** The asset name the instance saves its changes under when it terminates. Set once. */
  key?: string;
  /** Asset names, or name prefixes, to restore from, in order. Defaults to `key`. */
  restoreKeys?: string[];
  onProgress?: (progress: MacosSnapshotProgress) => void;
}

/** A restore's progress, as the instance reports it. */
export interface MacosSnapshotProgress {
  phase: 'resolving' | 'downloading' | 'extracting' | 'restored' | 'skipped' | 'failed' | string;
  /** The asset name the restore matched. */
  key?: string;
  matchKind?: 'exact_hit' | 'prefix_hit' | string;
  /** Whether the bytes came through the regional accelerator or straight from storage. */
  source?: 'tag' | 'direct' | string;
  totalBytes?: number;
  doneBytes?: number;
  reason?: string;
  message?: string;
}

declare module './macos-instances' {
  namespace MacosInstanceCreateParams {
    interface Spec {
      /**
       * The instance's own outbound traffic settings. `egress.headers` are the domains whose
       * requests from the instance carry headers, next to `Limrun-Instance-Id`, with no tunnel,
       * and those headers. The API takes no such field: the SDK leaves it out of the create
       * request, waits for the instance to be ready even when `wait` is false, and sends the
       * headers with {@link MacosClient.setEgressHeaders}'s `PUT /egress-headers`,
       * retrying a 502, another 5xx or a network error with backoff. `create` resolves only
       * once the instance applied the set. If it refuses the set (400), cannot read a secret
       * (503) or the retries run out, the instance is deleted, unless `reuseIfExists` was set,
       * and `create` rejects with a {@link MacosEgressHeadersError}.
       *
       * The instance is labeled `egress-headers=<digest>` of the domains, header names and
       * secret references, so `reuseIfExists` returns only an instance with the same egress
       * settings, which is sent the set again. A secret is read with the instance's role, so
       * grant it `secret:<target>:read`. `asResponse()` skips the set.
       */
      egress?: MacosEgress;
    }
  }

  interface MacosInstances {
    /** Create a client that works inside a running macOS instance. */
    createClient(params: MacosCreateClientParams): Promise<MacosClient>;
    /** List the instance's persisted session artifacts, optionally narrowed to one kind. */
    listSessionArtifacts(
      id: string,
      kind?: SessionArtifactKind,
      options?: RequestOptions,
    ): APIPromise<SessionArtifact[]>;
    /** List the instance's persisted screen recordings. */
    listRecordings(id: string, options?: RequestOptions): APIPromise<SessionArtifact[]>;
    /** List the instance's persisted app log captures. */
    listAppLogs(id: string, options?: RequestOptions): APIPromise<SessionArtifact[]>;
    /** List the instance's persisted event log captures. */
    listEvents(id: string, options?: RequestOptions): APIPromise<SessionArtifact[]>;
    /** List the instance's persisted performance captures. */
    listPerformanceCaptures(id: string, options?: RequestOptions): APIPromise<SessionArtifact[]>;
  }
}

/**
 * Setting the egress headers given in `spec.egress.headers` failed after the instance was
 * created. `deleted` tells whether the SDK deleted it; with `reuseIfExists` it never does.
 */
export class MacosEgressHeadersError extends LimrunError {
  /** The HTTP status the instance answered with, absent for a network error. */
  readonly status: number | undefined;

  constructor(
    readonly instance: MacosInstance,
    readonly deleted: boolean,
    readonly cause: unknown,
  ) {
    super(
      `${cause instanceof Error ? cause.message : String(cause)}\n` +
        (deleted ?
          `Deleted macOS instance ${instance.metadata.id}.`
        : `macOS instance ${instance.metadata.id} is still running.`),
    );
    const status = (cause as { status?: unknown } | null)?.status;
    this.status = typeof status === 'number' ? status : undefined;
  }
}

// The method body lives in a subclass and is grafted onto the generated class,
// as for the other instance types, so generated files need no patch.
class MacosInstancesHelpers extends MacosInstances {
  override async createClient(params: MacosCreateClientParams): Promise<MacosClient> {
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
    const log = createDaemonLogger('[MacosInstance]', params.logLevel ?? 'info');

    function tail<T extends { ts: number }>(
      kind: 'applogs' | 'events' | 'performance',
      handlers: MacosStreamHandlers<T>,
    ): () => void {
      return streamSessionEntries<T>({
        url: `${apiUrl}/session/${kind}/events`,
        token,
        onEntry: handlers.onEntry,
        onReplayed: handlers.onReplayed,
        onError: handlers.onError,
      });
    }

    // Restores in progress by request ID; the instance sends progress before the result.
    const restoreProgress = new Map<string, (progress: MacosSnapshotProgress) => void>();
    const transport = await openSignalingTransport({
      apiUrl,
      token,
      logger: {
        debug: (...args) => log('debug', args.map(String).join(' ')),
        info: (...args) => log('info', args.map(String).join(' ')),
        warn: (...args) => log('warn', args.map(String).join(' ')),
        error: (...args) => log('error', args.map(String).join(' ')),
      },
      handleMessage: (message: SignalingMessage) => {
        if (message.type !== 'restoreSnapshotProgress') return false;
        if (message['progress']) restoreProgress.get(message.id)?.(message['progress']);
        return true;
      },
    });
    const send = <T = void>(
      type: string,
      params: Record<string, unknown> = {},
      transform?: (message: SignalingMessage) => T,
      timeoutMs?: number,
    ): Promise<T> =>
      transport.request<T>(type, params, transform ?? ((() => undefined) as () => T), timeoutMs);

    // limulator's appInstallation, which the instance takes for a Mac app.
    const installApp = (
      source: AssetSource,
      options?: MacosInstallAppOptions,
    ): Promise<MacosInstallAppResult> =>
      send(
        'appInstallation',
        {
          ...assetSourceFields(source),
          ...(options?.md5 !== undefined && { md5: options.md5 }),
          ...(options?.launchMode !== undefined && { launchMode: options.launchMode }),
        },
        (msg): MacosInstallAppResult => ({
          bundleId: msg['bundleId'],
          ...(msg['url'] !== undefined && { url: msg['url'] }),
          ...(msg['assetName'] !== undefined && { assetName: msg['assetName'] }),
        }),
        options?.timeoutMs ?? installAppTimeoutMs,
      );

    const filesUrl = (path: string, extra = '') =>
      `${apiUrl}/files?${new URLSearchParams({ path }).toString()}${extra ? `&${extra}` : ''}`;
    const checked = async (response: Response, what: string) => {
      if (!response.ok) throw new Error(`${what} failed: ${response.status} ${await response.text()}`);
      return response;
    };

    return {
      run: createBuildRun({ apiUrl, token, log }),

      async sync(localFolder, options = {}) {
        const destination = (options.destination ?? nodePath.basename(nodePath.resolve(localFolder))).replace(
          /\/+$/,
          '',
        );
        const rootName = nodePath.posix.basename(destination);
        if (!destination || rootName === '~' || rootName === '.' || rootName === '..') {
          throw new Error(
            `destination "${options.destination}" must name a folder of its own, such as ~/app`,
          );
        }
        // One cache per local folder and destination, so two destinations never share a basis.
        const { cacheKey, basisCacheDir } = deriveBasisCache(localFolder, options.basisCacheDir);
        // A folder of its own under the cache for each destination, given or default: a basis
        // describes what one guest folder holds, so two destinations never share one.
        const scoped = nodePath.join(
          basisCacheDir,
          createHash('sha1').update(destination).digest('hex').slice(0, 8),
        );
        const result = await syncFolderImpl(localFolder, {
          apiUrl,
          token,
          udid: cacheKey,
          install: false,
          launchMode: 'None',
          url: `${apiUrl}/folder-sync?${new URLSearchParams({ path: destination }).toString()}`,
          rootName,
          ignoreFn: await createIgnoreFn(localFolder, {
            // The whole cache, every destination's folder in it, stays out of the walk.
            basisCacheDir,
            log,
            xcodeDefaults: false,
            nestedGitignore: true,
            ...(options.ignore ? { additional: options.ignore } : {}),
            ...(options.include ? { include: options.include } : {}),
          }),
          basisCacheDir: scoped,
          watch: options.watch ?? false,
          log,
          syncSymlinks: true,
          ...(options.onSyncComplete ? { onSyncComplete: options.onSyncComplete } : {}),
        });
        return {
          destination,
          ...(result.bytesSent !== undefined ? { bytesSent: result.bytesSent } : {}),
          ...(result.stopWatching ? { stopWatching: result.stopWatching } : {}),
        };
      },

      pushFile(localPath, remotePath) {
        if (!remotePath) throw new Error('remotePath must not be empty');
        return pushLocalFile(filesUrl(remotePath), token, localPath, true);
      },

      async pull(remotePath, localPath) {
        if (!remotePath) throw new Error('remotePath must not be empty');
        const target = await pullTarget(remotePath, localPath);
        return pullToLocalPath(filesUrl(remotePath, pullQuery()), token, remotePath, target);
      },

      async listFiles(path) {
        const query = path ? `?${new URLSearchParams({ path }).toString()}` : '';
        const response = await nodeProxyTransport.fetch(`${apiUrl}/files/list${query}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        await checked(response as unknown as Response, `Listing of '${path ?? '~'}'`);
        return ((await response.json()) as { entries: MacosFileEntry[] }).entries;
      },

      async deleteFile(path) {
        if (!path) throw new Error('path must not be empty');
        const response = await nodeProxyTransport.fetch(filesUrl(path), {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
        });
        await checked(response as unknown as Response, `Deletion of '${path}'`);
      },

      disconnect: () => transport.disconnect(),
      keepAlive: () => transport.keepAlive(),
      getConnectionState: () => transport.getConnectionState(),
      onConnectionStateChange: (callback) => transport.onConnectionStateChange(callback),

      enableSsh(publicKey: string): Promise<MacosSshAccess> {
        return send('enableSsh', { publicKey }, (msg) => ({ user: msg['user'], port: msg['port'] }));
      },

      setEgressHeaders(set) {
        return putEgressHeaders(apiUrl, token, set);
      },

      startPortForward(localPort, remotePort, options) {
        const url = new URL(apiUrl);
        url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
        url.pathname = `${url.pathname.replace(/\/$/, '')}/port-forward`;
        url.search = '';
        url.searchParams.set('port', String(remotePort));
        const { hostname, ...tunnelOptions } = options ?? {};
        return startTcpTunnel(url.toString(), token, hostname ?? '127.0.0.1', localPort, {
          mode: 'multiplexed',
          ...tunnelOptions,
        });
      },

      startTunnel(tunnelOptions) {
        return startDestinationTcpTunnel(
          deriveDestinationTunnelURL(apiUrl),
          token,
          destinationTunnelDialOptions(tunnelOptions, params.logLevel ?? 'info'),
        );
      },

      addCaCertificate(pem) {
        return postTrustedCaCertificate<TrustedCaCertificate>(`${apiUrl}/trusted-cas`, token, pem);
      },

      async startRecording(options) {
        if (options?.recordingId !== undefined) validateRecordingId(options.recordingId);
        return send(
          'startVideoRecordingSession',
          {
            ...(options?.recordingId !== undefined && { recordingId: options.recordingId }),
            ...(options?.quality !== undefined && { quality: options.quality }),
            ...(options?.audio !== undefined && { audio: options.audio }),
            ...persistFields(options?.persist),
          },
          (msg) => msg['recordingId'] as string,
        );
      },

      async stopRecording(recordingId, saveTo = {}) {
        if (recordingId !== undefined) validateRecordingId(recordingId);
        const stoppedId = await send(
          'stopVideoRecordingSession',
          {
            ...(recordingId !== undefined && { recordingId }),
            ...(saveTo.presignedUrl && { upload: { presignedUrl: saveTo.presignedUrl } }),
          },
          (msg) => msg['recordingId'] as string | undefined,
          recordingStopTimeoutMs,
        );
        const stopped = stoppedId || recordingId;
        if (!stopped) throw new Error('the instance did not say which recording stopped');
        const downloadUrl = `${apiUrl}/files?name=${encodeURIComponent(`recording_${stopped}.mp4`)}`;
        if (saveTo.localPath) await downloadFileToLocalPath(downloadUrl, token, saveTo.localPath);
        return downloadUrl;
      },

      async startSpeakerRecording(options) {
        if (options?.recordingId !== undefined) validateRecordingId(options.recordingId);
        return send(
          'startSpeakerRecording',
          { ...(options?.recordingId !== undefined && { recordingId: options.recordingId }) },
          (msg) => msg['recordingId'] as string,
        );
      },

      async stopSpeakerRecording(recordingId, saveTo = {}) {
        if (recordingId !== undefined) validateRecordingId(recordingId);
        const stoppedId = await send(
          'stopSpeakerRecording',
          { ...(recordingId !== undefined && { recordingId }) },
          (msg) => msg['recordingId'] as string | undefined,
        );
        const stopped = stoppedId || recordingId;
        if (!stopped) throw new Error('the instance did not say which speaker recording stopped');
        const downloadUrl = `${apiUrl}/files?name=${encodeURIComponent(`speaker_${stopped}.wav`)}`;
        if (saveTo.localPath) await downloadFileToLocalPath(downloadUrl, token, saveTo.localPath);
        return downloadUrl;
      },

      listApps() {
        // The instance sends the list as JSON text, as limulator does.
        return send('listApps', {}, (msg): MacosInstalledApp[] => {
          const apps = typeof msg['apps'] === 'string' ? JSON.parse(msg['apps']) : msg['apps'];
          return Array.isArray(apps) ? apps : [];
        });
      },

      launchApp(app, options) {
        return send(
          'launchApp',
          {
            bundleId: app,
            ...(options?.mode !== undefined && { mode: options.mode }),
            ...(options?.arguments !== undefined && { args: options.arguments }),
            ...(options?.env !== undefined && { env: options.env }),
          },
          (msg): MacosLaunchAppResult => ({
            bundleId: msg['bundleId'] ?? app,
            pid: msg['pid'],
            launched: msg['launched'] ?? false,
          }),
          launchAppTimeoutMs,
        );
      },

      installApp,

      installAppByName(assetName, options) {
        return installApp({ assetName }, options);
      },

      async terminateApp(bundleId) {
        await send('terminateApp', { bundleId });
      },

      appLogTail(bundleId, lines) {
        return send('appLogTail', { bundleId, lines }, (msg) => (msg['logs'] as string | undefined) ?? '');
      },

      streamAppLog(bundleId, handlers) {
        // Server-sent events on the instance API, one event per line, as on iOS.
        const stream = new LogStream({ apiUrl, token, bundleId });
        let ended = false;
        const fail = (error: Error) => {
          if (ended) return;
          ended = true;
          stream.stop();
          handlers.onError?.(error);
        };
        stream.on('line', (line) => handlers.onEntry(line));
        stream.on('error', fail);
        stream.on('close', () => fail(new Error('the app log stream ended')));
        return () => {
          ended = true;
          stream.stop();
        };
      },

      async startAppLogCapture({ bundleId, persist }) {
        if (!bundleId) throw new Error('bundleId must be a non-empty string');
        await send('startAppLogCapture', { bundleId, ...persistFields(persist) });
      },

      async stopAppLogCapture() {
        await send('stopAppLogCapture', {}, undefined, captureStopTimeoutMs);
      },

      async startEventCapture(options) {
        await send('startEventCapture', { ...persistFields(options?.persist) });
      },

      async stopEventCapture() {
        await send('stopEventCapture', {}, undefined, captureStopTimeoutMs);
      },

      async startPerformanceCapture(options) {
        await send('startPerformanceCapture', { ...ttlFields(options?.ttlSeconds) });
      },

      async stopPerformanceCapture() {
        await send('stopPerformanceCapture', {}, undefined, captureStopTimeoutMs);
      },

      streamAppLogCapture(handlers) {
        return tail<SessionLogLine>('applogs', handlers);
      },

      streamEventCapture(handlers) {
        return tail<SessionEvent>('events', handlers);
      },

      streamPerformance(handlers) {
        return tail<PerformanceSample>('performance', handlers);
      },

      getTunnelStatus() {
        return getDestinationTunnelStatus(apiUrl, token);
      },

      async stopTunnel(tunnelId) {
        await stopDestinationTunnel(apiUrl, token, tunnelId);
      },

      screenshot(): Promise<Buffer> {
        return send('screenshot', {}, (msg) =>
          Buffer.from((msg['base64'] as string | undefined) ?? '', 'base64'),
        );
      },

      async tap(point, options) {
        await send('tap', { x: point.x, y: point.y, ...(options?.button && { button: options.button }) });
      },

      async typeText(text) {
        await send('typeText', { text });
      },

      async pressKey(key, modifiers) {
        await send('pressKey', { key, ...(modifiers?.length && { modifiers }) });
      },

      async scroll({ dx, dy, at }) {
        await send('scroll', { dx: dx ?? 0, dy: dy ?? 0, ...(at && { coordinate: [at.x, at.y] }) });
      },

      async restoreSnapshot({
        onProgress,
        key,
        restoreKeys,
      }: MacosSnapshotRestoreOptions): Promise<MacosSnapshotProgress> {
        const id = transport.nextId();
        let last: MacosSnapshotProgress | undefined;
        restoreProgress.set(id, (progress) => {
          last = progress;
          onProgress?.(progress);
        });
        try {
          // A restore downloads the whole disk, so it waits as long as the connection lasts.
          let final: MacosSnapshotProgress | undefined;
          try {
            final = await transport.request<MacosSnapshotProgress | undefined>(
              'restoreSnapshot',
              { ...(key !== undefined && { key }), ...(restoreKeys !== undefined && { restoreKeys }) },
              (msg) => msg['progress'] as MacosSnapshotProgress | undefined,
              0,
              id,
            );
          } catch (error) {
            // A failed restore is an outcome, as it was reported in its progress, not an error.
            if (last?.phase === 'failed') return last;
            throw error;
          }
          if (final && final !== last) onProgress?.(final);
          const result = final ?? last;
          if (!result) throw new Error('the instance finished the restore without reporting its progress');
          return result;
        } finally {
          restoreProgress.delete(id);
        }
      },

      async drag(from, to, options) {
        await send('drag', {
          fromX: from.x,
          fromY: from.y,
          toX: to.x,
          toY: to.y,
          ...(options?.durationMs !== undefined && { durationMs: options.durationMs }),
        });
      },
    };
  }
}

// A stop answers once its persisted capture or recording is uploaded, which grows with its length.
const captureStopTimeoutMs = 300_000;
const recordingStopTimeoutMs = 180_000;
// A first launch or a relaunch can take longer than the default, as on iOS.
const launchAppTimeoutMs = 90_000;
const installAppTimeoutMs = 10 * 60_000;

MacosInstances.prototype.createClient = MacosInstancesHelpers.prototype.createClient;

// The API takes no egress headers, so create sends them to the ready instance itself.
const createInstance = MacosInstances.prototype.create;
MacosInstances.prototype.create = function (
  this: MacosInstances,
  params: MacosInstanceCreateParams,
  options?: RequestOptions,
): APIPromise<MacosInstance> {
  if (!params.spec?.egress) return createInstance.call(this, params, options);
  const { egress, ...spec } = params.spec;
  const egressHeaders = egress.headers;
  if (!egressHeaders) return createInstance.call(this, { ...params, spec }, options);
  const request: MacosInstanceCreateParams = {
    ...params,
    wait: true,
    spec,
    metadata: {
      ...params.metadata,
      labels: { ...params.metadata?.labels, [EGRESS_HEADERS_LABEL]: egressHeadersLabelValue(egressHeaders) },
    },
  };
  const client = this._client;
  const fetchImpl = callerFetch(client, options);
  return createInstance.call(this, request, options)._thenUnwrap(async (instance: MacosInstance) => {
    try {
      if (!instance.status.apiUrl) throw new Error('Instance not ready: apiUrl is not available');
      await putEgressHeadersWithRetry(
        instance.status.apiUrl,
        instanceToken(instance),
        egressHeaders,
        (line) => loggerFor(client).warn(line),
        fetchImpl,
      );
      return instance;
    } catch (err) {
      // reuseIfExists may have returned an instance that was already running; it is left as it is.
      const deleted =
        !params.reuseIfExists &&
        (await this.delete(instance.metadata.id).then(
          () => true,
          () => false,
        ));
      throw new MacosEgressHeadersError(instance, deleted, err);
    }
  }) as unknown as APIPromise<MacosInstance>;
};

/**
 * The fetch the caller configured for the API calls, with its fetchOptions, so the requests
 * create sends to the instance itself go through the same transport. Without either, the
 * instance is reached as every instance request is, through the proxy-aware transport.
 */
function callerFetch(client: Limrun, options?: RequestOptions): Fetch | undefined {
  const configured = (client as unknown as { _options: ClientOptions })._options;
  if (!configured.fetch && !client.fetchOptions && !options?.fetchOptions) return undefined;
  const fetch = configured.fetch ?? globalThis.fetch;
  return (url, init) =>
    fetch(url, {
      ...(client.fetchOptions as RequestInit),
      ...(options?.fetchOptions as RequestInit),
      ...init,
    });
}

MacosInstances.prototype.listSessionArtifacts = function (
  this: MacosInstances,
  id: string,
  kind?: SessionArtifactKind,
  options?: RequestOptions,
): APIPromise<SessionArtifact[]> {
  return this._client.get(path`/v1/macos_instances/${id}/session_artifacts`, {
    query: kind ? { kind } : undefined,
    ...options,
  });
};
MacosInstances.prototype.listRecordings = function (this: MacosInstances, id, options) {
  return this.listSessionArtifacts(id, 'recording', options);
};
MacosInstances.prototype.listAppLogs = function (this: MacosInstances, id, options) {
  return this.listSessionArtifacts(id, 'appLog', options);
};
MacosInstances.prototype.listEvents = function (this: MacosInstances, id, options) {
  return this.listSessionArtifacts(id, 'eventLog', options);
};
MacosInstances.prototype.listPerformanceCaptures = function (this: MacosInstances, id, options) {
  return this.listSessionArtifacts(id, 'performance', options);
};

/** validateRecordingId refuses an ID the instance would refuse, before anything is sent. */
function validateRecordingId(recordingId: string): void {
  if (!/^[a-z0-9][a-z0-9_-]{0,63}$/.test(recordingId)) {
    throw new Error('recordingId must match ^[a-z0-9][a-z0-9_-]{0,63}$');
  }
}
