import { assetSourceFields, type AssetSource } from './internal/asset-source';
export type { AssetSource } from './internal/asset-source';
import os from 'os';
import crypto from 'crypto';
import path from 'path';
import fs from 'fs';
import { EventEmitter } from 'events';
import { assertPort, startReverseTcpTunnel, type ReverseTunnel } from './tunnel';
import {
  destinationTunnelDialOptions,
  startDestinationTcpTunnel,
  type DestinationTcpTunnel,
  type DestinationTunnelStartOptions,
} from './destination-tunnel-dialer';
import { type SyncFolderResult, type FolderSyncOptions, syncFolder } from './folder-sync';
import { createIgnoreFn } from './folder-sync-ignore';
import { runXctestStream, type IosXctestEvent, type RunXctestRequest } from './internal/xctest-run';
export type { IosXctestEvent, RunXctestRequest } from './internal/xctest-run';
import { prepareAppBundlePath, watchAppArchive } from './app-archive';
import { downloadFileToLocalPath } from './internal/download-file';
import { followDaemonSnapshot } from './internal/daemon-snapshot';
import {
  isIosRequestRestoreTerminal,
  IosSnapshotRequestUnavailableError,
  IosSnapshotTimeoutError,
  type IosSnapshotRequestStatus,
  type IosSnapshotRestoreOptions,
} from './ios-snapshot';
import { sleep } from './internal/utils/sleep';
import { nodeProxyTransport } from './internal/proxy-transport';
import { pullQuery, pullTarget, pullToLocalPath, type PullResult } from './internal/file-transfer';
export type { PullResult } from './internal/file-transfer';
import { requestBlockedDomains } from './internal/blocked-domains';
import { postTrustedCaCertificate } from './internal/trusted-ca';
import {
  getDestinationTunnelStatus,
  stopDestinationTunnel,
  type DestinationTunnelStatus,
} from './internal/destination-tunnel-management';
import { deriveDestinationTunnelURL } from './internal/destination-tunnel-url';
import { LimrunError } from './core/error';
import {
  startHttpProxy as startLocalHttpProxy,
  startForwardHttpProxy as startLocalForwardHttpProxy,
  type StartForwardHttpProxyOptions,
} from './http-proxy';
import { startXcrunShim as startClientXcrunShim } from './ios-shim';
import { deriveTargetHttpPortUrlPrefix } from './target-http-port';
import { persistFields, ttlFields, type PersistOption } from './internal/persist-option';
import { streamSessionEntries } from './internal/session-stream';
import type { SessionLogLine, SessionEvent, PerformanceSample } from './resources/session-artifacts';
import { LogStream } from './log-stream';
import {
  openSignalingTransport,
  type ConnectionState,
  type ConnectionStateCallback,
  type SignalingMessage,
  type SignalingTransport,
} from './internal/signaling-transport';

export { type PersistOption } from './internal/persist-option';
export { LogStream, type LogStreamEvents } from './log-stream';

export { type ConnectionState, type ConnectionStateCallback } from './internal/signaling-transport';

const ACTIVE_RECORDING_FILENAME = 'recording.mp4';
export const REVERSE_TUNNEL_REMOTE_PORT_MIN = 57090;
export const REVERSE_TUNNEL_REMOTE_PORT_MAX = 57099;
/** Default tapElement timeout; see TapElementOptions.timeoutMs. */
export const TAP_ELEMENT_TIMEOUT_MS = 90_000;

function buildDownloadUrl(apiUrl: string, recordingId?: string): string {
  const filename = recordingId ? `recording_${recordingId}.mp4` : ACTIVE_RECORDING_FILENAME;
  return `${apiUrl}/files?name=${encodeURIComponent(filename)}`;
}

/** The speaker recording's WAV file under the instance's /files. */
export function speakerRecordingDownloadUrl(apiUrl: string, recordingId: string): string {
  return `${apiUrl}/files?name=${encodeURIComponent(`speaker_${recordingId}.wav`)}`;
}

function validateRecordingId(recordingId: string): void {
  if (/^[a-z0-9][a-z0-9_-]{0,63}$/.exec(recordingId)?.[0] !== recordingId) {
    throw new Error(
      'recordingId must be 1–64 lowercase letters, digits, underscores or hyphens, start with a letter or digit',
    );
  }
}

export type RecordingOptions = {
  quality?: RecordingQuality;
  persist?: PersistOption;
  display?: DuoDisplay;
  touchIndicators?: boolean;
  /** Record the simulator's speaker beside the screen. Defaults to true. */
  audio?: boolean;
};

export type SpeakerRecordingDestination = { localPath?: string };

export type RecordingDestination = { presignedUrl?: string; localPath?: string };

export function deriveReverseTunnelUrl(apiUrl: string, remotePort: number): string {
  const url = new URL(apiUrl);
  if (url.protocol === 'https:') {
    url.protocol = 'wss:';
  } else if (url.protocol === 'http:') {
    url.protocol = 'ws:';
  } else {
    throw new Error(`Unsupported apiUrl protocol for reverse tunnel: ${url.protocol}`);
  }
  url.pathname = `${url.pathname.replace(/\/+$/, '')}/reverse-tunnel`;
  url.search = '';
  url.hash = '';
  url.searchParams.set('remotePort', String(remotePort));
  return url.toString();
}

export type { ReverseTunnel } from './tunnel';
export type Tunnel = DestinationTcpTunnel;
export type TunnelOptions = DestinationTunnelStartOptions;
export type TunnelStatus = DestinationTunnelStatus;

/** A CA certificate the simulator now trusts. */
export type TrustedCaCertificate = {
  /** SHA-256 of the certificate's DER encoding, in hex. */
  sha256: string;
};

/**
 * Events emitted by a simctl execution
 */
export interface SimctlExecutionEvents {
  stdout: (data: Buffer) => void;
  stderr: (data: Buffer) => void;
  'line-stdout': (line: string) => void;
  'line-stderr': (line: string) => void;
  exit: (code: number) => void;
  error: (error: Error) => void;
}

// ============================================================================
// Accessibility Selector - used for element-based operations
// ============================================================================

/**
 * Selector criteria for finding accessibility elements.
 * All non-undefined fields must match for an element to be selected.
 */
export type AccessibilitySelector = {
  /** Match by AXUniqueId (accessibilityIdentifier) - exact match */
  AXUniqueId?: string;
  /** Match by AXLabel - exact match */
  AXLabel?: string;
  /** Match by AXLabel - contains (case-insensitive) */
  AXLabelContains?: string;
  /** Match by element type/role (e.g., "Button", "TextField") - case-insensitive */
  type?: string;
  /** Match by title - exact match */
  title?: string;
  /** Match by title - contains (case-insensitive) */
  titleContains?: string;
  /** Match by AXValue - exact match */
  AXValue?: string;
};

/**
 * A point on the screen for accessibility queries
 */
export type AccessibilityPoint = {
  x: number;
  y: number;
};

export type ElementTreeFrame = {
  height: number;
  width: number;
  x: number;
  y: number;
};

export type ElementTreeNode = {
  AXFrame: string;
  AXLabel?: string | null;
  AXUniqueId?: string | null;
  AXValue?: string | null;
  children?: ElementTreeNode[];
  /** True when visibleOnly omitted offscreen descendants of this container. */
  has_offscreen_children?: boolean;
  content_required: boolean;
  custom_actions: string[];
  enabled: boolean;
  frame: ElementTreeFrame;
  help?: string | null;
  pid: number;
  role: string;
  role_description: string;
  subrole?: string | null;
  title?: string | null;
  traits: string[];
  type: string;
};

export type ElementTree = ElementTreeNode[];

/**
 * Which reader answers an element tree request.
 * - `accessibility` (default): the tree assistive technologies see. It leaves out elements the
 *   software keyboard covers and has no container types for navigation bars or tab bars.
 * - `xcuitest`: XCTest's own snapshot, the tree XCUITest queries. Navigation bars, tab bars, the
 *   keyboard and alerts arrive as typed containers with their children. Full-tree reads only:
 *   omit `point` and `visibleOnly`. Takes about a second per read.
 */
export type ElementTreeSource = 'accessibility' | 'xcuitest';

export type ElementTreeOptions = {
  /** Skip branches whose nonempty frames fall outside the display. Full-tree reads only. Defaults to false. */
  visibleOnly?: boolean;
  /** Which reader answers. Defaults to `accessibility`. */
  source?: ElementTreeSource;
  /**
   * Wait up to this many milliseconds, at most 30000, for the screen to settle before answering:
   * until two reads in a row match and the screen stops animating. A blinking text caret does not
   * count as activity. {@link ElementTreeRead.idle} says whether it settled in time.
   */
  waitForIdleTimeoutMs?: number;
};

/** The software keyboard on screen. `frame` uses the element tree's coordinates. */
export type KeyboardState = {
  frame: ElementTreeFrame;
};

/**
 * An alert covering the app. `system` is a system prompt, such as a permission request; `app` is the
 * app's own alert or confirmation dialog. Sheets are not reported.
 */
export type ModalState = {
  kind: 'system' | 'app';
  label: string | null;
};

/** An element tree together with what the server reports about the screen around it. */
export type ElementTreeRead = {
  tree: ElementTree;
  /**
   * The software keyboard on full-tree reads from the `accessibility` source, or `null` when it is
   * hidden. Absent on point reads, and on `xcuitest` reads, whose tree has XCTest's own Keyboard element.
   */
  keyboard?: KeyboardState | null;
  /** The alert covering the app on `xcuitest` reads, or `null` when there is none. Absent on other reads. */
  modal?: ModalState | null;
  /** Whether the screen settled in time. Present only when `waitForIdleTimeoutMs` was set. */
  idle?: boolean;
};

/** Where typed text would go. */
export type FocusedElement = {
  /** The element that reports focus, or `null` when none does. */
  element: ElementTreeNode | null;
  /**
   * The software keyboard, or `null` when it is hidden. A keyboard with no element means the focused
   * input is under the keyboard, which iOS leaves out of the tree: typeText still reaches it, and
   * setElementValue fails with the `covered_by_keyboard` code.
   */
  keyboard: KeyboardState | null;
};

/**
 * An iOS or macOS command the instance rejected. `message` is the server's error text; servers that
 * predate error codes leave `code` and `written` undefined. macOS instances never set `written`.
 */
export class CommandError extends Error {
  /**
   * The reason, stable to branch on: `no_focused_element`, `covered_by_keyboard`,
   * `element_not_found`, `ambiguous_selector`, `ambiguous_focus`, `no_usable_frame`, `busy`,
   * `invalid_request`, `unavailable`, `input_failed`, `internal`, `action_failed` (the element
   * lacks the action, such as an unknown custom action) or `timeout` (axWaitForElement).
   * New codes may appear.
   */
  readonly code: string | undefined;
  /**
   * Set by typeText, setElementValue and pressKey: `none` when nothing reached the app, so a retry
   * cannot double the text, and `unknown` when input had started.
   */
  readonly written: 'none' | 'unknown' | undefined;

  constructor(message: string, code?: string, written?: 'none' | 'unknown') {
    super(message);
    this.name = 'CommandError';
    this.code = code;
    this.written = written;
  }
}

export type ElementTreeResultMessage = {
  type: 'elementTreeResult';
  id: string;
  json: string;
};

export type ParsedElementTreeResultMessage = Omit<ElementTreeResultMessage, 'json'> & {
  tree: ElementTree;
};

export function parseElementTree(json: string): ElementTree {
  return JSON.parse(json) as ElementTree;
}

export function parseElementTreeResultMessage(
  message: string | ElementTreeResultMessage,
): ParsedElementTreeResultMessage {
  const parsedMessage =
    typeof message === 'string' ? (JSON.parse(message) as ElementTreeResultMessage) : message;

  return {
    type: parsedMessage.type,
    id: parsedMessage.id,
    tree: parseElementTree(parsedMessage.json),
  };
}

// ============================================================================
// Result Types
// ============================================================================

export type ScreenshotOptions = {
  /** Image encoding. Defaults to jpeg. PNG screenshots have no alpha channel. */
  format?: 'jpeg' | 'png';
  /** scaled uses tap-point dimensions; full preserves native pixels. Defaults to scaled. */
  size?: 'scaled' | 'full';
};

export type ScreenshotData = {
  /** Base64-encoded image data in the requested format. */
  base64: string;
  /** Width in points for scaled screenshots, or native pixels for full screenshots. */
  width: number;
  /** Height in points for scaled screenshots, or native pixels for full screenshots. */
  height: number;
};

export type TapElementResult = {
  elementLabel?: string;
  elementType?: string;
  /** The activation that ran. */
  method?: TapElementActivation;
};

/**
 * How tapElement activates the matched element. 'touch' (the server default)
 * scrolls the element into view when needed and synthesizes a real HID tap;
 * 'ax' performs an accessibility press without real touch events.
 */
export type TapElementActivation = 'touch' | 'ax';

export type TapElementOptions = {
  activate?: TapElementActivation;
  /**
   * Search for elements absent from the accessibility tree by paging the
   * screen and retrying, client-side. The server fails absent selectors
   * fast: virtualized lists materialize rows only on scroll, so whether a
   * miss is worth paging for is the caller's call. Elements already in the
   * tree are scrolled into view by the server without this option.
   */
  scrollSearch?: boolean;
  /**
   * Timeout in milliseconds, default 90 seconds. The server scrolls
   * elements it can see into view, and that can take well over 30s on busy
   * screens. With scrollSearch this is the total budget for the whole
   * search, not per attempt.
   */
  timeoutMs?: number;
};

export type TypeTextOptions = {
  /**
   * When false, skip the server's focused-field check and type blind. For
   * callers that focus fields by other means (e.g. vision-driven taps)
   * where the accessibility focus scan is unreliable. Default true.
   */
  requireFocus?: boolean;
};

export type ElementResult = {
  elementLabel?: string;
};

/**
 * The accessibility actions {@link InstanceClient.axAction} performs, with the names macOS uses.
 * - `press`: activate the element without a touch.
 * - `increment`, `decrement`: step a slider, stepper or other adjustable element.
 * - `cancel`: the element's escape, which dismisses a sheet or modal or goes back.
 * - `scrollToVisible`: scroll the element's scroll view until the element is on screen.
 */
export type AxStandardAction = 'press' | 'increment' | 'decrement' | 'cancel' | 'scrollToVisible';

/** Which way {@link InstanceClient.axScrollPage} scrolls: `down` reveals what is below. */
export type AxScrollDirection = 'up' | 'down' | 'left' | 'right';

/** What an `ax*` action went to. */
export type AxResult = {
  /** The element acted on, without its children, as it was before the action. */
  element?: ElementTreeNode;
};

export type AxWaitOptions = {
  /** Wait until no element matches, instead of until one does. Defaults to false. */
  gone?: boolean;
  /** How long the simulator waits, in milliseconds, from 0 to 60000. Defaults to 10000. */
  timeoutMs?: number;
};

export type InstalledApp = {
  bundleId: string;
  name: string;
  installType: string;
  /** Process ID at query time; absent when the app is not running. */
  pid?: number;
  /** App icon as a base64-encoded 64px PNG; absent when the runtime could not extract one. */
  icon?: string;
  /** Install time as epoch milliseconds; absent when the runtime cannot tell (e.g. iOS system apps). */
  installedAt?: number;
};

export type LsofEntry = {
  kind: 'unix';
  path: string;
};

/** Which app {@link InstanceClient.sampleStacks} samples, and for how long. */
export type SampleStacksOptions = {
  /** Defaults to the app launched last, leaving out XCTest runners. */
  bundleId?: string;
  /** 1 to 30 seconds. Defaults to 5. */
  durationSeconds?: number;
};

/** The call stacks of a running app over a few seconds. */
export type StackSample = {
  bundleId: string;
  /** The process that was sampled. */
  pid: number;
  durationSeconds: number;
  /** The report of the simulator's `sample` tool, as the tool printed it. */
  report: string;
};

/** Which app {@link InstanceClient.memoryReport} inspects. */
export type MemoryReportOptions = {
  /** Defaults to the app launched last, leaving out XCTest runners. */
  bundleId?: string;
};

/** The memory of a running app at one moment. */
export type MemoryReport = {
  bundleId: string;
  /** The process that was inspected. */
  pid: number;
  /** The app's memory footprint when the report started. */
  footprintBytes: number;
  /** The highest footprint of this process since it started. */
  peakFootprintBytes: number;
  /** Leaked allocations found; absent when the tool's totals could not be read. */
  leakCount?: number;
  /** Bytes held by those allocations. */
  leakedBytes?: number;
  /** The report of the simulator's `leaks` tool, as the tool printed it. */
  leaks: string;
  /** The heap by class, from `heap -s`. */
  heap: string;
  /** The memory regions, from `vmmap --summary`. */
  regions: string;
};

/**
 * The instance answered 404 to a stack sample or memory report: its runtime
 * predates them, or the instance no longer exists.
 */
export class AppProfilingUnavailableError extends LimrunError {
  constructor() {
    super(
      'This instance cannot profile apps: its runtime predates stack samples and memory reports, or the instance no longer exists.',
    );
    this.name = 'AppProfilingUnavailableError';
  }
}

export type DuoDisplay = 'outer' | 'inner';

export type FoldDisplay = {
  id: DuoDisplay;
  screenId: number;
  trackId: string;
  width: number;
  height: number;
  scale: number;
  orientation: number;
  /** True when this display presents content. Omitted if native activity is unavailable; transitions may activate both panels. */
  active?: boolean;
};

export type DuoOrientation = 'portrait' | 'pud' | 'landscape-left' | 'landscape-right';

export type FoldState = {
  orientation: DuoOrientation;
  /** Commanded mechanical angle in degrees. UIKit can report a calibrated angle. */
  angleDegrees: number;
  minAngleDegrees: number;
  maxAngleDegrees: number;
  displays: FoldDisplay[];
};

export type DeviceInfo = {
  /** Device UDID */
  udid: string;
  /** Screen width in points (Swift Double) */
  screenWidth: number;
  /** Screen height in points (Swift Double) */
  screenHeight: number;
  /** Device model name */
  model: string;
  /** Current interface orientation, when the simulator can report it. */
  orientation?: 'portrait' | 'portraitUpsideDown' | 'landscapeLeft' | 'landscapeRight';
  /** Current display width in points, accounting for orientation. */
  displayWidth?: number;
  /** Current display height in points, accounting for orientation. */
  displayHeight?: number;
  /** Simulator OS version, e.g. "26.4" */
  osVersion?: string;
};

export type AppInstallationResult = {
  /** The asset name supplied to installApp, when used. */
  assetName?: string;
  /** The supplied URL, or an empty string for a named asset. */
  url: string;
  /** Bundle ID of the installed app */
  bundleId: string;
};

export type KeychainRestoreResult = {
  durationMs: number;
};

export type HttpProxyOptions = {
  remoteBaseUrl: string;
  localPort: number;
};

export type ForwardHttpProxyOptions = Omit<StartForwardHttpProxyOptions, 'headers'>;

/**
 * Targets a file operation at an installed app's container instead of the
 * sandbox staging folder. Mirrors `simctl get_app_container` semantics.
 */
export type ContainerTargetOptions = {
  /** Bundle ID of the installed app whose container should be targeted. */
  bundleId: string;
  /**
   * Container to target: `app`, `data`, or a specific App Group identifier.
   * Defaults to `app` server-side, matching `simctl get_app_container`.
   */
  containerType?: string;
};

/** A file or directory inside the simulator staging folder or an app container. */
export type IosFileEntry = {
  /** Entry name within the listed directory. */
  name: string;
  /** Entry path relative to the selected storage root; usable with pullFile/pushFile/deleteFile. */
  path: string;
  /** Whether the entry is a directory. */
  isDirectory: boolean;
  /** File size in bytes. Omitted for directories. */
  size?: number;
};

/**
 * Options for playing a video file as the simulated camera feed.
 */
export type CameraVideoOptions = {
  /**
   * Whether to restart the video when it ends. When false the video
   * plays once and the camera feed freezes on its last frame.
   * @default true
   */
  loop?: boolean;
};

/**
 * Result of auto-discovering a StoreKit configuration from the
 * simulator's cached sandbox response.
 */
export type StoreKitDiscoverResult = {
  /** Number of amp-api items decoded from the sandbox response. */
  itemsFound: number;
  /** Number of non-subscription products in the generated `.storekit`. */
  productsCount: number;
  /** Total number of auto-renewing subscriptions across all groups. */
  subscriptionsCount: number;
  /** Number of subscription groups in the generated `.storekit`. */
  subscriptionGroupsCount: number;
};

/**
 * Options for {@link InstanceClient.discoverStoreKitConfig}.
 */
export type StoreKitDiscoverOptions = {
  /**
   * Seconds the server blocks while polling for a sandbox response. Clamped
   * server-side to [1, 300]. Default 120.
   */
  timeoutSeconds?: number;
  /** Stops waiting when it fires; the call then rejects with the signal's reason. */
  signal?: AbortSignal;
};

/**
 * Strategy used by {@link InstanceClient.softReset}.
 *
 * - `data` (default): terminate + wipe the app's data container only.
 *   Fast; intended for "start the scenario over" loops.
 * - `full`: take the app back to freshly-opened-simulator state —
 *   terminate + wipe shared App Group containers + `simctl uninstall`
 *   (bundle + data container) + drop cfprefsd's NSUserDefaults cache
 *   + `simctl keychain reset` + `simctl privacy reset all` +
 *   reinstall from the last cached source .app path.
 *
 * Both strategies relaunch the app after the reset completes.
 */
export type SoftResetStrategy = 'data' | 'full';

/**
 * Options for {@link InstanceClient.softReset}.
 */
export type SoftResetOptions = {
  /** Reset strategy. Defaults to `data` server-side. */
  strategy?: SoftResetStrategy;
};

export type LaunchAppMode = 'ForegroundIfRunning' | 'RelaunchIfRunning';

export type DetoxLaunchRuntime = {
  kind: 'detox';
  serverUrl: string;
  sessionId: string;
  version?: string;
};

export type LaunchAppRuntime = DetoxLaunchRuntime;

/**
 * Why a launched or watched app shut down.
 * - `crash`: the process died on a fatal signal; `crash` details are attached.
 * - `exit`: the process ended without a crash and was not stopped through the SDK.
 * - `terminated`: the app was stopped via {@link InstanceClient.terminateApp} or a relaunch.
 */
export type AppExitReason = 'crash' | 'exit' | 'terminated';

export type AppCrashInfo = {
  processName: string;
  pid: number;
  /** Exception type and signal, for example `EXC_BAD_ACCESS (SIGSEGV) at 0x10`. */
  shortMsg: string;
  /** The crash message the app left, such as an uncaught exception's reason, else `shortMsg`. */
  longMsg: string;
  /**
   * The crashed thread's frames, with symbol names for the app's own code, followed by the
   * binary images they belong to. Symbolicate file and line with your dSYM, for example
   * `atos -o App.dSYM -l <load address> <frame address>`.
   */
  stackTrace: string;
  timeMillis: number;
};

export type AppExitInfo = {
  bundleId: string;
  reason: AppExitReason;
  crash?: AppCrashInfo;
};

/**
 * Called when the app shuts down. For a launched app the logs array contains one entry per
 * stdout/stderr line that launch produced; a watched app reports no logs. `info` carries the
 * exit reason plus crash details when applicable.
 */
export type LaunchAppExitCallback = (logs: string[], info: AppExitInfo) => Promise<void> | void;

/** Handle for a watch registered via {@link InstanceClient.monitorApp} or {@link InstanceClient.watchApp}. */
export type AppWatch = {
  /** Identifier of this watch on the server. */
  execId: string;
  /** Cancels the watch; its callbacks will not be invoked afterwards. */
  stop: () => Promise<void>;
};

/** What {@link InstanceClient.monitorApp} reports. Pass either callback or both. */
export type AppMonitorCallbacks = {
  /** Called at every exit of any process of the app. Monitored apps report no logs. */
  onExit?: LaunchAppExitCallback;
  /** Called for each sample of a main-thread hang and once at its end. */
  onHang?: AppHangCallback;
};

/**
 * A sample of an app's main-thread hang, or the hang's end. The main thread is hung once it has
 * not answered for 1 second. The simulator samples a hang 1, 3, 6 and 10 seconds in, then reports
 * once more when the main thread answers or the app exits.
 */
export type AppHangInfo = {
  bundleId: string;
  pid: number;
  /** Numbers the process's hangs from 1. A hang's samples and its end share it. */
  hangId: number;
  /** `false` for a sample while the main thread is still hung, `true` once it answered or the app exited. */
  ended: boolean;
  /** The hang's age at this sample, or its whole length at the end. */
  durationMs: number;
  /**
   * The main thread's run state at the sample: `running`, `waiting`, `uninterruptible`, `stopped`
   * or `halted`. This and the fields below come with samples only, each left out when the app
   * could not read it.
   */
  mainThreadState?: string;
  /**
   * CPU time the main thread used during the hang. Close to `durationMs` while `running` means the
   * app kept its main thread busy; near zero while `waiting` means it waited, and `stackTrace`
   * shows on what.
   */
  mainThreadCpuMs?: number;
  /** The part of `mainThreadCpuMs` spent in the kernel, for example reading compressed memory back. */
  mainThreadKernelMs?: number;
  /** CPU time all of the app's threads used during the hang. */
  appCpuMs?: number;
  /** Pages the app read in from disk during the hang. */
  pageIns?: number;
  /** The app's memory footprint at the sample. */
  footprintBytes?: number;
  /**
   * The main thread's frames, with symbol names for the app's own code, followed by the binary
   * images they belong to, laid out like {@link AppCrashInfo.stackTrace}.
   */
  stackTrace?: string;
};

/** Called for each sample of a hang and once at its end. */
export type AppHangCallback = (info: AppHangInfo) => Promise<void> | void;

type LaunchAppCommonOptions = {
  /** App environment variables. Requires relaunch; reserved keys and existing launch variables are ignored. */
  env?: Record<string, string>;
  /** Secret references resolved on the simulator before launching the app. */
  envFromSecret?: Record<string, string>;
  /** Called once when the launched app exits, crashes, or is terminated. */
  onExit?: LaunchAppExitCallback;
  /**
   * Called for each sample of the launched process's main-thread hangs and once at each hang's
   * end, until that process exits. Simulators that predate hang reports launch the app without
   * them. See {@link InstanceClient.monitorApp}.
   */
  onHang?: AppHangCallback;
};

type StandardLaunchAppOptions = LaunchAppCommonOptions & {
  /**
   * Launch behavior when the app may already be running.
   * Defaults to `ForegroundIfRunning`, or `RelaunchIfRunning` when env is nonempty.
   */
  mode?: LaunchAppMode;
  runtime?: undefined;
};

type RuntimeLaunchAppOptions = LaunchAppCommonOptions & {
  /** Runtime launches must relaunch so runtime injection is applied. */
  mode?: Extract<LaunchAppMode, 'RelaunchIfRunning'>;
  /** Optional app runtime to attach during launch. */
  runtime: LaunchAppRuntime;
};

export type LaunchAppOptions = StandardLaunchAppOptions | RuntimeLaunchAppOptions;

/**
 * Result of a {@link InstanceClient.softReset} call.
 */
export type SoftResetResult = {
  /** Strategy that was actually applied. */
  strategy: SoftResetStrategy;
  /** Bundle ID that was reset. */
  bundleId: string;
  /**
   * Top-level entries removed from the app's data container.
   * Only populated when `strategy === 'data'`.
   */
  itemsCleared?: number;
  /** Wall-clock duration of the reset on the server. */
  durationMs: number;
};

export type ReverseTunnelOptions = {
  /** Port to listen on near the simulator. Must be in 57090-57099. */
  remotePort: number;
  /** Local port for a client-first service on the user's machine. Defaults to remotePort. */
  localPort?: number;
  /** Local host on the user's machine. Defaults to 127.0.0.1. */
  localHost?: string;
  /** Controls tunnel logging verbosity. Defaults to the instance client's log level. */
  logLevel?: LogLevel;
};

/**
 * Result from a command execution (xcrun, xcodebuild, etc.)
 */
export type CommandResult = {
  /** Standard output from the command */
  stdout: string;
  /** Standard error from the command */
  stderr: string;
  /** Exit code of the command */
  exitCode: number;
};

export type AppInstallationOptions = {
  /** MD5 hash for caching - if provided and matches cached version, skips download */
  md5?: string;
  /** Client-side timeout for app installation. Defaults to 120 seconds. */
  timeoutMs?: number;
  /**
   * Launch mode after installation:
   * - 'ForegroundIfRunning': Bring to foreground if already running, otherwise launch
   * - 'RelaunchIfRunning': Kill and relaunch if already running
   * - undefined: Don't launch after installation
   */
  launchMode?: 'ForegroundIfRunning' | 'RelaunchIfRunning';
};

// ============================================================================
// performActions - batch action execution (ran sequentially inside the pod,
// stopping on the first failure).
// ============================================================================

/**
 * A single action in a `performActions` batch. The `type` tag matches the
 * request-side message `type` used by the equivalent single-action methods.
 *
 * HID primitives (`touchDown`/`touchMove`/`touchUp`, `keyDown`/`keyUp`,
 * `buttonDown`/`buttonUp`) are deliberately unpaired so callers can build
 * their own gestures (e.g. long-press = `touchDown` + `wait` + `touchUp`).
 * Supply x2 and y2 together for a second touch, keeping the same contact count
 * through down, move, and up. Both contacts use the selected display space.
 */
export type PerformAction =
  | { type: 'tap'; x: number; y: number; screenWidth?: number; screenHeight?: number }
  // tapElement/typeText deliberately carry no activate/strategy options in
  // batches: the server's batch decoder does not read them (use the
  // single-shot methods for strategy control).
  | { type: 'tapElement'; selector: AccessibilitySelector }
  | { type: 'incrementElement'; selector: AccessibilitySelector }
  | { type: 'decrementElement'; selector: AccessibilitySelector }
  | { type: 'setElementValue'; text: string; selector: AccessibilitySelector }
  | { type: 'typeText'; text: string; pressEnter?: boolean }
  | { type: 'pressKey'; key: string; modifiers?: string[] }
  | {
      type: 'scroll';
      direction: 'up' | 'down' | 'left' | 'right';
      pixels: number;
      coordinate?: [number, number];
      momentum?: number;
    }
  | { type: 'toggleKeyboard' }
  | { type: 'openUrl'; url: string }
  | { type: 'setOrientation'; orientation: DeviceOrientation }
  | { type: 'wait'; durationMs: number }
  | {
      type: 'touchDown';
      x: number;
      y: number;
      x2?: number;
      y2?: number;
      screenWidth?: number;
      screenHeight?: number;
    }
  | {
      type: 'touchMove';
      x: number;
      y: number;
      x2?: number;
      y2?: number;
      screenWidth?: number;
      screenHeight?: number;
    }
  | {
      type: 'touchUp';
      x: number;
      y: number;
      x2?: number;
      y2?: number;
      screenWidth?: number;
      screenHeight?: number;
    }
  | { type: 'keyDown'; keyCode: number }
  | { type: 'keyUp'; keyCode: number }
  | {
      type: 'buttonDown';
      button: 'home' | 'lock' | 'side' | 'applePay' | 'softwareKeyboard' | 'volumeUp' | 'volumeDown' | string;
    }
  | {
      type: 'buttonUp';
      button: 'home' | 'lock' | 'side' | 'applePay' | 'softwareKeyboard' | 'volumeUp' | 'volumeDown' | string;
    }
  /**
   * Press or release any HID usage by page and usage, such as page `0x0C`
   * usage `0x6F` for Brightness Increment. Page `7` usages are keyboard keys.
   * Simulators on Xcode before 27 accept only keyboard usages and the
   * Consumer usages of the buttons above.
   */
  | { type: 'usageDown'; usagePage: number; usage: number }
  | { type: 'usageUp'; usagePage: number; usage: number };

/**
 * A device orientation. `deviceInfo` reports the same names in camelCase.
 * `Landscape` is the older name of `LandscapeRight`.
 */
export type DeviceOrientation =
  | 'Portrait'
  | 'PortraitUpsideDown'
  | 'LandscapeLeft'
  | 'LandscapeRight'
  | 'Landscape';

/**
 * A privacy service for {@link InstanceClient.setPermission}. Location goes
 * through `simctl privacy` instead.
 */
export type PrivacyService =
  | 'calendar'
  | 'camera'
  | 'contacts'
  | 'faceid'
  | 'health'
  | 'homekit'
  | 'medialibrary'
  | 'microphone'
  | 'motion'
  | 'notifications'
  | 'photos'
  | 'reminders'
  | 'siri'
  | 'speech'
  | 'usertracking';

/**
 * A privacy decision. `limited` applies only to `photos` and `critical`
 * (critical alerts allowed too) only to `notifications`. `unset` removes the
 * decision, so the app asks again.
 */
export type PermissionStatus = 'granted' | 'denied' | 'limited' | 'critical' | 'unset';

/** System services {@link InstanceClient.restartServices} can restart. */
export type RestartableService =
  | 'com.apple.SpringBoard'
  | 'com.apple.locationd'
  | 'com.apple.tccd'
  | 'com.apple.akd';

/**
 * Per-action result in a `performActions` batch. `type` identifies which
 * action the result corresponds to; `error` is non-null when that action
 * failed. Element-based actions additionally populate `elementLabel` and
 * `elementType` on success.
 */
export type PerformActionResult = {
  type: string;
  elementLabel?: string;
  elementType?: string;
  error?: string;
  /** Why the action failed; see {@link CommandError.code}. */
  code?: string;
  /** Whether a failed text action's input reached the app; see {@link CommandError.written}. */
  written?: 'none' | 'unknown';
};

/**
 * Aggregate result of a successful `performActions` call. `results.length`
 * matches the number of actions submitted.
 *
 * When the batch stops early because an action failed, `performActions`
 * rejects with the failing action's error message — it does not resolve.
 */
export type PerformActionsResult = {
  results: PerformActionResult[];
};

/** Result of a successful {@link InstanceClient.playOnMicrophone} call. */
export type IosPlayOnMicrophoneResult = {
  /** Duration of the decoded audio in microseconds. */
  duration: number;
  /** Whether playback stops after one pass (true) or loops until stopped (false). */
  once: boolean;
};

/** Mock-microphone state returned by {@link InstanceClient.microphoneStatus}. */
export type IosMicrophoneStatus = {
  /** Active audio source. */
  source: 'silence' | 'file' | 'webrtcMic';
  /** Path of the currently playing file, when source is `file`. */
  filePath?: string;
};

/** A requested restore waits past the simulator's own bound on a download before giving up. */
const SNAPSHOT_RESTORE_TIMEOUT_MS = 20 * 60 * 1000;

/**
 * A client for interacting with a Limrun iOS instance
 */
export type InstanceClient = {
  /**
   * Take a screenshot of the active screen
   * @returns A promise that resolves to the screenshot data with base64 image and dimensions
   */
  screenshot: (options?: ScreenshotOptions) => Promise<ScreenshotData>;

  /**
   * Get the element tree (accessibility hierarchy) of the current screen
   * @param point Optional point to get the element at that specific location
   * @returns A promise that resolves to the parsed accessibility tree
   */
  elementTree: (point?: AccessibilityPoint, options?: ElementTreeOptions) => Promise<ElementTree>;

  /**
   * Get the raw element tree string returned by the server.
   * @param point Optional point to get the element at that specific location
   * @returns A promise that resolves to the raw accessibility tree payload
   */
  elementTreeRaw: (point?: AccessibilityPoint, options?: ElementTreeOptions) => Promise<string>;

  /**
   * Get the element tree with what the server reports about the screen: the software keyboard,
   * the alert covering the app, and whether the screen settled.
   * @param point Optional point to get the element at that specific location
   */
  readElementTree: (point?: AccessibilityPoint, options?: ElementTreeOptions) => Promise<ElementTreeRead>;

  /**
   * Get the element typed text would go to, and the software keyboard.
   */
  focusedElement: () => Promise<FocusedElement>;

  /**
   * Tap at the specified coordinates on the active screen (uses native screen dimensions)
   * @param x X coordinate in points
   * @param y Y coordinate in points
   */
  tap: (x: number, y: number) => Promise<void>;

  /**
   * Tap at coordinates with explicit screen size.
   * Use this when coordinates are in a different coordinate space than the device's native dimensions.
   * @param x X coordinate in the provided screen coordinate space
   * @param y Y coordinate in the provided screen coordinate space
   * @param screenWidth Width of the coordinate space
   * @param screenHeight Height of the coordinate space
   */
  tapWithScreenSize: (x: number, y: number, screenWidth: number, screenHeight: number) => Promise<void>;

  /**
   * Tap an accessibility element by selector
   * @param selector The selector criteria to find the element
   * @param options Optional activation control; the server default is a real
   *   HID tap that scrolls the element into view first, `{ activate: 'ax' }`
   *   forces an accessibility press
   * @returns Information about the tapped element, including which method ran
   */
  tapElement: (selector: AccessibilitySelector, options?: TapElementOptions) => Promise<TapElementResult>;

  /**
   * Increment an accessibility element (useful for sliders, steppers, etc.)
   * @param selector The selector criteria to find the element
   * @returns Information about the incremented element
   */
  incrementElement: (selector: AccessibilitySelector) => Promise<ElementResult>;

  /**
   * Decrement an accessibility element (useful for sliders, steppers, etc.)
   * @param selector The selector criteria to find the element
   * @returns Information about the decremented element
   */
  decrementElement: (selector: AccessibilitySelector) => Promise<ElementResult>;

  /**
   * Set an element's value directly, without key events. Much faster than
   * typing, but the app's key-event text delegates do not fire; use typeText
   * for real typing.
   * @param text The text value to set
   * @param selector The selector to find the element. Omit it to target the
   *   focused element; the server resolves focus.
   * @returns Information about the modified element
   */
  setElementValue: (text: string, selector?: AccessibilitySelector) => Promise<ElementResult>;

  // The ax* methods match the macOS client's of the same names. A selector must match exactly one
  // element; a failure rejects with a CommandError whose code is, among others, `element_not_found`,
  // `ambiguous_selector`, `action_failed` or, for axWaitForElement, `timeout`.

  /**
   * Perform an accessibility action on an element, without a touch. `axPress` and its siblings
   * each perform one of these.
   * @param selector The selector to find the element
   * @param action Such as `press` or `cancel`
   * @returns The element acted on
   */
  axAction: (selector: AccessibilitySelector, action: AxStandardAction) => Promise<AxResult>;

  /** Activate an element without a touch, like VoiceOver's double tap. */
  axPress: (selector: AccessibilitySelector) => Promise<AxResult>;

  /** Step a slider, stepper or other adjustable element up, reporting the element. */
  axIncrement: (selector: AccessibilitySelector) => Promise<AxResult>;

  /** Step a slider, stepper or other adjustable element down, reporting the element. */
  axDecrement: (selector: AccessibilitySelector) => Promise<AxResult>;

  /** Perform an element's escape: dismiss the sheet or modal it is in, or go back. */
  axCancel: (selector: AccessibilitySelector) => Promise<AxResult>;

  /** Scroll an element's scroll view until the element is on screen. */
  axScrollToVisible: (selector: AccessibilitySelector) => Promise<AxResult>;

  /**
   * Perform one of an element's custom actions, such as a list row's swipe action `Delete` or
   * `Archive`. An unknown name fails with `action_failed`.
   * @param selector The selector to find the element
   * @param name The action's name as the element's `custom_actions` lists it
   */
  axCustom: (selector: AccessibilitySelector, name: string) => Promise<AxResult>;

  /**
   * Scroll the scroll view an element is in by one page. iOS only.
   * @param selector The selector to find the element, the scroll view or one inside it
   * @param direction `down` reveals what is below
   */
  axScrollPage: (selector: AccessibilitySelector, direction: AxScrollDirection) => Promise<AxResult>;

  /**
   * Wait until an element matches the selector, or with `gone` until none does. The simulator fails
   * with code `timeout` when `timeoutMs` passes first. Unlike the other element methods, more than
   * one element may match.
   * @returns The first element that matched, without its children, or null with `gone`
   */
  axWaitForElement: (
    selector: AccessibilitySelector,
    options?: AxWaitOptions,
  ) => Promise<ElementTreeNode | null>;

  /**
   * Type text into the focused field as real key events, so the app's text
   * delegates fire. Fails when no field is focused unless
   * `options.requireFocus` is false. Typing costs ~20ms per character; use
   * setElementValue for long strings that do not need key events.
   * @param text The text to type
   * @param pressEnter If true, press Enter after typing
   * @param options Typing options (requireFocus)
   */
  typeText: (text: string, pressEnter?: boolean, options?: TypeTextOptions) => Promise<void>;

  /**
   * Press a key on the keyboard, optionally with modifiers
   * @param key The key to press (e.g., 'a', 'enter', 'backspace', 'up', 'f1')
   * @param modifiers Optional modifier keys (e.g., ['shift'], ['command', 'shift'])
   */
  pressKey: (key: string, modifiers?: string[]) => Promise<void>;

  /**
   * Toggle the on-screen software keyboard visibility.
   * Equivalent to pressing Cmd+K in the iOS Simulator.
   */
  toggleKeyboard: () => Promise<void>;

  /**
   * Launch an installed app by bundle identifier
   * @param bundleId Bundle identifier of the app to launch
   * @param mode Optional launch mode:
   *   - 'ForegroundIfRunning' (default): bring to foreground if already running
   *   - 'RelaunchIfRunning': terminate and relaunch if already running
   *   Or a launch options object with optional mode and launch runtime.
   */
  launchApp: {
    (bundleId: string, mode?: LaunchAppMode): Promise<void>;
    (bundleId: string, options: LaunchAppOptions): Promise<void>;
  };

  /**
   * Terminate a running app by bundle identifier.
   * Succeeds silently if the app is not currently running.
   * @param bundleId Bundle identifier of the app to terminate
   */
  terminateApp: (bundleId: string) => Promise<void>;

  /**
   * Watch an app's exit or crash without launching it through {@link launchApp}, for example
   * an app opened with {@link openUrl} or already running. The callback fires once, with the
   * exit reason and crash details, the next time any process of the app exits. Watched apps
   * report no logs.
   *
   * @deprecated Use {@link monitorApp}, which reports every exit and hang of the app until you
   * stop it, including after relaunches. `watchApp` reports only the next exit and will be removed.
   *
   * The app does not need to be running yet: if it starts later, it is picked up automatically.
   *
   * @param bundleId Bundle identifier of the app to watch
   * @param onExit Called once when the watched app shuts down
   * @returns A handle whose `stop()` cancels the watch
   */
  watchApp: (bundleId: string, onExit: LaunchAppExitCallback) => Promise<AppWatch>;

  /**
   * Monitor an app without launching it through {@link launchApp}, for example an app a test
   * runner relaunches or one opened with {@link openUrl}. `onExit` fires at every exit of any
   * process of the app, with the reason and crash details. `onHang` fires for each sample of a
   * main-thread hang (no answer for 1 second or more) and once at its end. The monitor outlives
   * exits and relaunches until you stop it, and the app does not need to be running yet.
   *
   * Each app process reports at most 100 hangs. A simulator keeps its 8 newest monitors, so
   * starting a ninth silently ends the oldest. Simulators that predate monitors reject the call
   * after 10 seconds.
   *
   * @param bundleId Bundle identifier of the app to monitor
   * @param callbacks `onExit`, `onHang`, or both
   * @returns A handle whose `stop()` ends the monitor
   */
  monitorApp: (bundleId: string, callbacks: AppMonitorCallbacks) => Promise<AppWatch>;

  /**
   * Fetch the last N lines of app logs (combined stdout/stderr)
   * @param bundleId Bundle identifier of the app
   * @param lines Number of lines to return (clamped to server limit)
   */
  appLogTail: (bundleId: string, lines: number) => Promise<string>;

  /**
   * Stream app logs for a bundle ID, one line per event, over the instance's
   * `/app-logs/stream` server-sent events. The stream closes when the instance ends it.
   * @param bundleId Bundle identifier of the app
   * @returns LogStream handle (use .stop() to unsubscribe)
   */
  streamAppLog: (bundleId: string) => LogStream;

  /**
   * Stream syslog (batched lines every ~500ms)
   * @returns LogStream handle (use .stop() to unsubscribe)
   */
  streamSyslog: () => LogStream;

  /**
   * List installed apps on the simulator
   * @returns Array of installed apps with bundleId, name, installType, a pid for
   *   running apps, and, when available, a small base64 PNG icon
   */
  listApps: () => Promise<InstalledApp[]>;

  /**
   * Open a URL in the simulator (web URLs open in Safari, deep links open corresponding apps)
   * @param url The URL to open
   */
  openUrl: (url: string) => Promise<void>;

  /**
   * Install an app from a URL or asset name (supports .ipa or .app files, optionally zipped)
   * @param source A URL, or { assetName } resolved using the instance role's asset read permission
   * @param options Optional installation options (md5 for caching, launchMode)
   * @returns The installation result with bundle ID on success
   * @throws Error if installation fails (e.g., invalid app, download failure)
   */
  installApp: (source: AssetSource, options?: AppInstallationOptions) => Promise<AppInstallationResult>;

  /** Install an app by exact asset name using the instance role. */
  installAppByName: (assetName: string, options?: AppInstallationOptions) => Promise<AppInstallationResult>;

  /**
   * Save the simulator keychain as an unencrypted tar.gz archive at a presigned asset-storage URL.
   */
  saveKeychain: (options: { url: string }) => Promise<void>;

  /**
   * Download an unencrypted keychain tar.gz archive from a presigned asset-storage URL and apply it.
   */
  restoreKeychain: (options: { url: string }) => Promise<KeychainRestoreResult>;

  /**
   * Wipe the simulator keychain. The CA certificates Limrun and you installed
   * are put back.
   */
  resetKeychain: () => Promise<void>;

  /**
   * Set an app's privacy permission without a prompt. Setting `notifications`
   * restarts SpringBoard, which terminates every running app.
   */
  setPermission: (bundleId: string, service: PrivacyService, status: PermissionStatus) => Promise<void>;

  /**
   * Read an app's privacy permission. `unset` means the app has not asked yet.
   * The `notifications` permission cannot be read.
   */
  getPermission: (
    bundleId: string,
    service: Exclude<PrivacyService, 'notifications'>,
  ) => Promise<PermissionStatus>;

  /**
   * Restart system services, for example so system prompts pick up a new
   * language. Restarting SpringBoard terminates every running app; the call
   * returns once SpringBoard is back.
   */
  restartServices: (services: RestartableService[]) => Promise<void>;

  /**
   * Set the device orientation
   * @param orientation The orientation to set
   */
  setOrientation: (orientation: DeviceOrientation) => Promise<void>;
  /** Returns null for a simulator without a hinge. */
  getFoldState: () => Promise<FoldState | null>;
  /** Capture an upright Duo display. A powered-off display returns its native black image. */
  screenshotDisplay: (display: 'outer' | 'inner', options?: ScreenshotOptions) => Promise<ScreenshotData>;
  /** Tap in point coordinates returned by screenshotDisplay. */
  tapDisplay: (display: 'outer' | 'inner', x: number, y: number) => Promise<void>;
  setDuoOrientation: (orientation: DuoOrientation) => Promise<FoldState>;
  /** Sets the native Duo hinge: 0 closed, 180 flat. */
  setHingeAngle: (angleDegrees: number) => Promise<FoldState>;

  /**
   * Scroll in a direction by a specified number of pixels
   * @param direction Direction content moves: "up", "down", "left", "right"
   * @param pixels Total pixels to scroll (finger movement distance)
   * @param options Optional scroll options
   * @param options.display Duo display to scroll, in upright screenshotDisplay points. Omit to use the active display.
   * @param options.coordinate Starting coordinate [x, y]. Defaults to screen center.
   * @param options.momentum 0.0-1.0 controlling scroll speed and inertia. 0 (default) = slow scroll, no momentum. 1 = fastest with max inertia.
   */
  scroll: (
    direction: 'up' | 'down' | 'left' | 'right',
    pixels: number,
    options?: { coordinate?: [number, number]; momentum?: number; display?: DuoDisplay },
  ) => Promise<void>;

  /**
   * Run a sequence of actions sequentially inside the pod, without a
   * client round-trip between steps. On the first failing action the
   * batch stops early and this method rejects with that action's error
   * message; on full success it resolves with a `results` array that
   * has one entry per submitted action.
   *
   * In addition to the same actions as the single-action methods
   * (`tap`, `typeText`, `scroll`, `toggleKeyboard`, …) this accepts:
   * - `wait` for inline delays between actions,
   * - raw HID primitives (`touchDown`/`touchMove`/`touchUp`,
   *   `keyDown`/`keyUp`, `buttonDown`/`buttonUp`) for building custom
   *   gestures such as long-presses or bespoke scrolls.
   *
   * The default request timeout grows with the batch (sum of `wait`
   * durations + 2s per action + a 30s base) so a batch whose waits
   * alone exceed 30s won't time out client-side. Pass
   * `options.timeoutMs` to override.
   *
   * @param actions The actions to run in order.
   * @param options.display Duo display for coordinate taps, scrolls, and raw touches.
   * Uses upright screenshotDisplay points. Omit to use the active display. Element actions follow the active display.
   * @param options.timeoutMs Custom client-side timeout in milliseconds.
   * @throws If any action fails — subsequent actions are not executed.
   */
  performActions: (
    actions: PerformAction[],
    options?: { timeoutMs?: number; display?: DuoDisplay },
  ) => Promise<PerformActionsResult>;

  /**
   * Start recording the active screen. Use stopRecording() to stop the recording.
   * On Duo, follows native display activity and fits each panel into the initial
   * canvas without stretching. Pass display to keep recording one panel.
   * When provided, `quality` must be one of `5`, `6`, `7`, `8`, `9`, or `10`.
   * The server default is `5`. Touch ripples and drag trails are enabled while
   * recording by default. Set `touchIndicators: false` to omit them. The
   * simulator's speaker is recorded as an audio track unless `audio` is false.
   * With `persist`, the completed recording is uploaded to Limrun's bucket
   * when the recording stops or the instance terminates; list it with
   * `iosInstances.listRecordings`.
   */
  startRecording: (options?: RecordingOptions) => Promise<void>;

  /**
   * Start an independent recording and return its ID. Concurrent recordings share
   * one encoder and must use the same quality, display, and touchIndicators.
   * Up to eight recordings may be active or uploading. Stop them in any order.
   * Omit recordingId to generate one. IDs cannot be reused during the instance lifetime.
   */
  startRecordingSession: (options?: RecordingOptions & { recordingId?: string }) => Promise<string>;

  /** Stop the given recording, or the latest active recording when omitted. Returns its authenticated download URL. */
  stopRecordingSession: (recordingId?: string, saveTo?: RecordingDestination) => Promise<string>;

  /**
   * Start recording the simulator's speaker alone, into a 48 kHz mono 16-bit
   * WAV file, and return its ID. Up to eight speaker recordings may run at
   * once. Omit recordingId to generate one. IDs cannot be reused during the
   * instance lifetime.
   */
  startSpeakerRecording: (options?: { recordingId?: string }) => Promise<string>;

  /**
   * Stop the given speaker recording, or the latest one when omitted, and
   * return its authenticated download URL, valid while the instance runs.
   * With `saveTo.localPath`, the client also downloads the WAV file there.
   */
  stopSpeakerRecording: (recordingId?: string, saveTo?: SpeakerRecordingDestination) => Promise<string>;

  /**
   * Stop the active server-side recording.
   * If `saveTo.presignedUrl` is provided, the server uploads the completed file there before resolving.
   * If `saveTo.localPath` is provided, the client downloads the completed file to that path.
   * If both are provided, both are performed.
   * Returns a download URL for the completed recording that can be used to download using the token.
   * Note that the download URL is only valid while the instance is running.
   */
  stopRecording: (saveTo: RecordingDestination) => Promise<string>;

  /**
   * Start capturing an app's logs (one JSONL object per line) for the given
   * bundle id. One app log capture runs at a time; the server rejects a
   * second start. With `persist`, the capture is uploaded to Limrun's bucket
   * when it stops or the instance terminates; list it with
   * `iosInstances.listAppLogs`.
   */
  startAppLogCapture: (options: { bundleId: string; persist?: PersistOption }) => Promise<void>;

  /** Stop the active app log capture. */
  stopAppLogCapture: () => Promise<void>;

  /**
   * Start capturing the coalesced event log of user and agent actions (one
   * JSONL object per line). One event capture runs at a time; the server
   * rejects a second start. With `persist`, the capture is uploaded to
   * Limrun's bucket when it stops or the instance terminates; list it with
   * `iosInstances.listEvents`.
   */
  startEventCapture: (options?: { persist?: PersistOption }) => Promise<void>;

  /** Stop the active event capture. */
  stopEventCapture: () => Promise<void>;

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
   * Start saving the running apps' {@link PerformanceSample}s. The instance
   * samples whether or not anything listens, so this capture always persists:
   * it is uploaded to Limrun's bucket when it stops or the instance
   * terminates, kept for `ttlSeconds` (server default 72h); list it with
   * `iosInstances.listPerformanceCaptures`. One performance capture runs at a
   * time; the server rejects a second start.
   */
  startPerformanceCapture: (options?: { ttlSeconds?: number }) => Promise<void>;

  /** Stop the active performance capture and upload it. */
  stopPerformanceCapture: () => Promise<void>;

  /**
   * Tail the running apps' {@link PerformanceSample}s; no capture is needed.
   * On connect the instance replays its recent samples, so a late subscriber
   * still sees history. Same reconnect and lifecycle semantics as
   * {@link streamAppLogCapture}, except that a gap longer than the replay
   * window loses the samples in between.
   */
  streamPerformance: (handlers: PerformanceStreamHandlers) => () => void;

  /**
   * Sample the call stacks of a running app to see where it spends time. The
   * app keeps running. Only apps you installed can be sampled. A simulator
   * runs on a Mac, so the report shows which code is busy, not how long the
   * same work takes on a device.
   *
   * @throws {AppProfilingUnavailableError} If the instance's runtime predates this.
   * @throws An error carrying the HTTP `status` when the instance refuses: 422 if the app is
   * not running, 409 while another sample or report is in progress.
   */
  sampleStacks: (options?: SampleStacksOptions) => Promise<StackSample>;

  /**
   * Report the memory of a running app: its footprint, leaked allocations, its
   * heap by class and its memory regions. The app keeps running. Only apps
   * you installed can be inspected.
   *
   * @throws {AppProfilingUnavailableError} If the instance's runtime predates this.
   * @throws An error carrying the HTTP `status` when the instance refuses: 422 if the app is
   * not running, 409 while another sample or report is in progress.
   */
  memoryReport: (options?: MemoryReportOptions) => Promise<MemoryReport>;

  /**
   * Play an audio file as the simulator's microphone input. Stage the file on
   * the instance first with `pushFile` (no bundle ID); `path` is the same
   * name used there. Loops until stopped by default; pass `once: true` to
   * play a single pass. Playing a new file replaces the current one.
   * Apps launched via `launchApp` get the microphone permission pre-granted.
   */
  playOnMicrophone: (path: string, options?: { once?: boolean }) => Promise<IosPlayOnMicrophoneResult>;

  /** Stop mock-microphone file playback, if any. */
  stopMicrophonePlayback: () => Promise<void>;

  /** Get the current mock-microphone state. */
  microphoneStatus: () => Promise<IosMicrophoneStatus>;

  /** Send an application-level keepAlive message on the control websocket. */
  keepAlive: () => void;

  /**
   * Sync an iOS app bundle folder to the server and (optionally) install/launch it.
   * @param localAppBundlePath The path to the local app bundle folder
   * @param opts Optional sync options
   * @param opts.install If true, install the app after syncing. Defaults to true.
   * @param opts.basisCacheDir Directory for the client-side folder-sync cache.
   * @param opts.launchMode "None": install without launching. "ForegroundIfRunning" (default): bring to foreground if already running, otherwise launch. "RelaunchIfRunning": kill and relaunch if already running.
   * @param opts.watch If true, watch the folder and re-sync on any changes (debounced, single-flight).
   */
  syncApp: (
    localAppBundlePath: string,
    opts?: {
      install?: boolean;
      basisCacheDir?: string;
      launchMode?: FolderSyncOptions['launchMode'];
      watch?: boolean;
      /** Called after every successful sync, including watch-triggered re-syncs. */
      onSyncComplete?: FolderSyncOptions['onSyncComplete'];
    },
  ) => Promise<SyncFolderResult>;

  /**
   * Sync the output of `xcodebuild build-for-testing` (the products folder that holds the
   * `.xctestrun`, the test bundles and their host apps) to the simulator without installing
   * anything, so runXctest can run it. Later syncs of the same folder send only what changed.
   * @param localProductsPath The local products folder, such as `Build/Products`
   * @param opts.rootName Name of the folder on the simulator. Defaults to a name derived from the
   * local path, so the same folder always syncs to the same place.
   * @param opts.basisCacheDir Directory for the client-side folder-sync cache.
   * @returns The root to pass to runXctest and the bytes sent.
   */
  syncTestProducts: (
    localProductsPath: string,
    opts?: { rootName?: string; basisCacheDir?: string },
  ) => Promise<{ root: string; bytesSent: number }>;

  /**
   * Run the tests of a products tree that syncTestProducts synced, on this simulator. Yields each
   * finished case, then the summary. When the iteration ends without a summary, the run died
   * partway. Breaking out of the loop or aborting `opts.signal` cancels the run.
   *
   * @example
   * ```typescript
   * const { root } = await client.syncTestProducts('./Build/Products');
   * for await (const event of client.runXctest({ root, onlyTesting: ['AppTests'] })) {
   *   if (event.type === 'case') console.log(event.testClass, event.method, event.passed);
   * }
   * ```
   */
  runXctest: (request: RunXctestRequest, opts?: { signal?: AbortSignal }) => AsyncGenerator<IosXctestEvent>;

  /**
   * Register a StoreKit local-test configuration for an app on the
   * simulator. The bytes are the contents of a `.storekit` file — typically
   * the one Xcode generates via File → New → StoreKit Configuration File
   * → Sync with App Store Connect. The simulator immediately wires the
   * Octane file for `bundleId` so the app's next StoreKit product request
   * hits the local test environment (no Apple Account dialog, no sandbox).
   *
   * @param bundleId Bundle ID of the app the config is for.
   * @param storekit Raw `.storekit` JSON bytes.
   */
  setStoreKitConfig: (bundleId: string, storekit: Buffer | Uint8Array) => Promise<void>;

  /**
   * Trust a PEM-encoded CA certificate on the simulator, for example the CA of
   * an intercepting proxy you record traffic with. Safari and apps trust it on
   * their next connection. It lasts for the life of the instance, and adding a
   * certificate the simulator already trusts changes nothing.
   */
  addCaCertificate: (pem: string) => Promise<TrustedCaCertificate>;

  /**
   * Replace the names the simulator cannot resolve, so its apps and browser never
   * reach them, and return the list in force. Each entry is an exact name, or a
   * `*.` wildcard that covers every subdomain but not the name itself: blocking a
   * whole site takes both `example.com` and `*.example.com`. An empty list
   * unblocks everything. Connections an app already holds stay open until it
   * reconnects, so relaunch the app after blocking a site it has open.
   */
  setBlockedDomains: (domains: string[]) => Promise<string[]>;

  /** The names the simulator cannot resolve. */
  getBlockedDomains: () => Promise<string[]>;

  /**
   * Clear the registered StoreKit configuration for `bundleId` and
   * remove the app's Octane file so subsequent StoreKit requests fall
   * back to the real sandbox. Safe to call when nothing is registered
   * for the bundle.
   */
  clearStoreKitConfig: (bundleId: string) => Promise<void>;

  /**
   * Auto-generate and register a `.storekit` configuration for `bundleId`
   * by polling the simulator's storekitd cache for a captured sandbox
   * response. Blocks server-side for up to `timeoutSeconds` (default 120).
   *
   * Requires the bundle to have IAPs registered in App Store Connect
   * sandbox AND the app to trigger a StoreKit product fetch during the
   * wait window — typically by opening its paywall.
   *
   * @throws If the server times out or no IAPs are registered in sandbox.
   */
  discoverStoreKitConfig: (
    bundleId: string,
    options?: StoreKitDiscoverOptions,
  ) => Promise<StoreKitDiscoverResult>;

  /**
   * Soft-reset an installed app on the simulator.
   *
   * Strategies (see {@link SoftResetStrategy} for details):
   * - `data` (default): wipe the app's data container only.
   * - `full`: restore freshly-opened-simulator state (uninstall +
   *   reinstall from the cached source `.app`, clear keychain, privacy,
   *   NSUserDefaults cache, and shared App Group containers).
   *
   * Both strategies relaunch the app after the reset completes.
   *
   * @param bundleId Bundle ID of the installed app to reset.
   * @param options Reset options (currently just `strategy`).
   * @throws If the app is not installed (404), the reinstall source is
   *   missing for `strategy: 'full'` (409), or the request is malformed (400).
   */
  softReset: (bundleId: string, options?: SoftResetOptions) => Promise<SoftResetResult>;

  /**
   * Start a reverse tunnel from the simulator-facing LISTEN_IP:remotePort
   * to a user-local client-first TCP service, such as HTTP or WebSocket.
   */
  startReverseTunnel: (options: ReverseTunnelOptions) => Promise<ReverseTunnel>;

  /**
   * Transparently route declared simulator TCP destinations through this machine.
   *
   * The caller owns the returned tunnel and must close it. Disconnecting this
   * instance client does not close the tunnel.
   */
  startTunnel: (options: TunnelOptions) => Promise<Tunnel>;

  /** Get the active destination tunnel and most recent terminal failure. */
  getTunnelStatus: () => Promise<TunnelStatus>;

  /** Stop the active tunnel only when its ID matches `tunnelId`. */
  stopTunnel: (tunnelId: string) => Promise<void>;

  /**
   * The URL of an HTTP port exposed by the iOS instance, derived from the
   * client's apiUrl. Requests to it authenticate with the instance token as a
   * Bearer authorization header.
   *
   * @throws If the port is invalid or the client's apiUrl does not end in `/api`.
   */
  targetHttpPortUrl: (port: number) => string;

  /**
   * Start a local HTTP proxy to a port exposed by the iOS instance.
   *
   * Returns the local port the proxy is listening on. The proxy is closed when
   * the client disconnects.
   */
  startHttpProxy: (options: HttpProxyOptions) => Promise<number>;

  /**
   * Start a local HTTP forward proxy (for clients driven by JVM/system proxy
   * settings, like Maestro) that rewrites loopback requests on `matchPort` to a
   * port exposed by the iOS instance and passes other targets through.
   *
   * Returns the local port the proxy is listening on. The proxy is closed when
   * the client disconnects.
   */
  startForwardHttpProxy: (options: ForwardHttpProxyOptions) => Promise<number>;

  /**
   * Disconnect from the Limrun instance
   */
  disconnect: () => void;

  /**
   * Get current connection state
   */
  getConnectionState: () => ConnectionState;

  /**
   * Register callback for connection state changes
   * @returns A function to unregister the callback
   */
  onConnectionStateChange: (callback: ConnectionStateCallback) => () => void;

  /**
   * Run `simctl` command targeting the instance with given arguments.
   * Returns an EventEmitter that streams stdout, stderr, and exit events.
   *
   * @param args Arguments to pass to simctl
   * @param opts Options for the simctl execution
   * @param opts.disconnectOnExit If true, disconnect from the instance when the command completes
   * @param opts.stdin Data written to the command's standard input, which is then closed
   * @returns A SimctlExecution handle for listening to command output
   *
   * @example
   * ```typescript
   * const execution = client.simctl(['boot', 'device-id']);
   *
   * // Listen to raw data
   * execution.on('stdout', (data) => {
   *   console.log('stdout:', data.toString());
   * });
   *
   * // Or listen line-by-line
   * execution.on('line-stdout', (line) => {
   *   console.log('Line:', line);
   * });
   *
   * execution.on('line-stderr', (line) => {
   *   console.error('Error:', line);
   * });
   *
   * execution.on('exit', (code) => {
   *   console.log('Process exited with code:', code);
   * });
   *
   * // Or wait for completion
   * const result = await execution.wait();
   * console.log('Exit code:', result.code);
   * console.log('Full stdout:', result.stdout.toString());
   *
   * // Disconnect from the instance when the command finishes
   * const execution2 = client.simctl(['status'], { disconnectOnExit: true });
   *
   * // Stop a command that streams until stopped
   * const execution3 = client.simctl(['spawn', 'booted', 'notifyutil', '-w', 'com.example.ready'], { timeoutMs: 5000 });
   * ```
   */
  simctl: (args: string[], opts?: SimctlOptions) => SimctlExecution;

  /**
   * Run Xcode's LLDB inside the simulator, attached to an app when `bundleId` or `pid` is given.
   * LLDB can debug the simulator's apps built with the `get-task-allow` entitlement, which
   * Xcode adds to debug builds.
   *
   * @param args Arguments passed to `lldb`, such as `['--batch', '-o', 'bt']`
   * @param opts Which process to attach to and how standard input is fed
   * @returns An LldbExecution handle for output and, with `keepStdinOpen`, live input
   *
   * @example
   * ```typescript
   * // One-shot: print a backtrace and detach
   * const result = await client
   *   .lldb(['--batch', '-o', 'bt', '-o', 'detach'], { bundleId: 'com.example.app' })
   *   .wait();
   * console.log(result.stdout);
   * ```
   */
  lldb: (args: string[], opts?: LldbOptions) => LldbExecution;

  /**
   * Push a local file to the simulator. Returns the path of the file on the simulator host
   * that can be used in simctl commands.
   *
   * When `opts.bundleId` is provided, `destination` is treated as a relative path inside
   * that app's container on the simulator (intermediate directories are created
   * as needed) instead of a filename in the sandbox staging folder.
   *
   * @param path The path of the local file to copy to the simulator.
   * @param destination The name of the file in the sandbox of the simulator, or a relative path inside the app container when `opts.bundleId` is set.
   * @param opts Optional app container targeting.
   * @param opts.bundleId Bundle ID of the installed app whose container should receive the file.
   * @param opts.containerType Container to target: `app`, `data`, or a specific App Group identifier. Defaults to `app` server-side, matching `simctl get_app_container`.
   * @returns A promise that resolves to the path of the file on the simulator host.
   */
  pushFile: (path: string, destination: string, opts?: ContainerTargetOptions) => Promise<string>;

  /**
   * Read a file from the simulator and return its content.
   *
   * When `opts.bundleId` is provided, `name` is treated as a relative path inside
   * that app's container; otherwise it addresses the sandbox staging folder
   * (the same namespace `pushFile` uploads to without a bundle ID).
   *
   * @param name The name of the file, or a relative path inside the app container when `opts.bundleId` is set.
   * @param opts Optional app container targeting (see `pushFile`).
   * @returns A promise that resolves to the file content.
   */
  pullFile: (name: string, opts?: ContainerTargetOptions) => Promise<Buffer>;

  /**
   * Download a file or folder from the simulator to `localPath`; a folder arrives as a tar,
   * compressed with zstd, and is unpacked there, merging with what is already there. When
   * `localPath` is an existing folder, the file or folder lands inside it under the remote's
   * name. Defaults to the remote's name in the current directory.
   *
   * `name` addresses what {@link pullFile} does: the sandbox staging folder, or a relative path
   * inside the app container when `opts.bundleId` is set. An instance that predates folder pulls
   * refuses a folder.
   */
  pull: (name: string, localPath?: string, opts?: ContainerTargetOptions) => Promise<PullResult>;

  /**
   * List a directory in the simulator staging folder or an app container.
   *
   * Returned paths are relative to the selected storage root and can be passed
   * directly to `pullFile`, `pushFile`, or `deleteFile` with the same options.
   *
   * @param path Relative directory to list. Empty or `.` lists the storage root.
   * @param opts Optional app container targeting (see `pushFile`).
   */
  listFiles: (path?: string, opts?: ContainerTargetOptions) => Promise<IosFileEntry[]>;

  /**
   * Delete a file or folder (recursively) on the simulator.
   *
   * When `opts.bundleId` is provided, `name` is treated as a relative path inside
   * that app's container; otherwise it addresses the sandbox staging folder.
   *
   * @param name The name of the file, or a relative path inside the app container when `opts.bundleId` is set.
   * @param opts Optional app container targeting (see `pushFile`).
   */
  deleteFile: (name: string, opts?: ContainerTargetOptions) => Promise<void>;

  /**
   * Play a local video file as the simulated camera feed.
   *
   * Uploads the file to the simulator and switches the camera source to
   * it, replacing the live WebRTC camera until {@link clearCameraVideo}
   * is called. Apps see the video through their regular
   * `AVCaptureSession` pipeline.
   *
   * By default the video loops; with `loop: false` it plays once and the
   * feed freezes on the last frame.
   *
   * @param path The path of the local video file to play as the camera.
   * @param opts Playback options (currently just `loop`).
   * @throws If the file has no decodable video track.
   */
  setCameraVideo: (path: string, opts?: CameraVideoOptions) => Promise<void>;

  /**
   * Stop video-file camera playback and restore the default WebRTC
   * camera source. Safe to call when no video is playing.
   */
  clearCameraVideo: () => Promise<void>;

  /**
   * Run `xcrun` command with the given arguments.
   * Unlike simctl, this returns the complete output once the command finishes (non-streaming).
   *
   * Only the following flags are allowed:
   * - `--sdk <value>`: Specify the SDK (e.g., 'iphonesimulator', 'iphoneos')
   * - `--show-sdk-version`: Show the SDK version
   * - `--show-sdk-build-version`: Show the SDK build version
   * - `--show-sdk-platform-version`: Show the SDK platform version
   *
   * @param args Arguments to pass to xcrun
   * @returns A promise that resolves to the command result with stdout, stderr, and exit code
   *
   * @example
   * ```typescript
   * // Get the SDK version for iphonesimulator
   * const result = await client.xcrun(['--sdk', 'iphonesimulator', '--show-sdk-version']);
   * console.log('SDK version:', result.stdout.trim());
   *
   * // Get the SDK build version (default SDK)
   * const buildResult = await client.xcrun(['--show-sdk-build-version']);
   * console.log('Build version:', buildResult.stdout.trim());
   *
   * // Get the SDK platform version for iphoneos
   * const platformResult = await client.xcrun(['--sdk', 'iphoneos', '--show-sdk-platform-version']);
   * console.log('Platform version:', platformResult.stdout.trim());
   * ```
   */
  xcrun: (args: string[]) => Promise<CommandResult>;

  /**
   * Start a local `xcrun` shim for this iOS instance.
   *
   * The returned directory contains an `xcrun` executable that can be prepended
   * to PATH for tools that shell out to `xcrun simctl`.
   */
  startXcrunShim: () => Promise<string>;

  /**
   * Run `xcodebuild` command with the given arguments.
   * Returns the complete output once the command finishes (non-streaming).
   *
   * Only `-version` is allowed (validated server-side).
   *
   * @param args Arguments to pass to xcodebuild
   * @returns A promise that resolves to the command result with stdout, stderr, and exit code
   *
   * @example
   * ```typescript
   * // Get the Xcode version
   * const result = await client.xcodebuild(['-version']);
   * console.log('Xcode version:', result.stdout);
   * // Output: Xcode 16.0
   * //         Build version 16A242d
   * ```
   */
  xcodebuild: (args: string[]) => Promise<CommandResult>;

  /**
   * List all open files on the instance. Useful to start tunnel to the
   * UNIX sockets listed here.
   * @returns A promise that resolves to a list of open files.
   */
  lsof: () => Promise<LsofEntry[]>;

  /**
   * Device information fetched during client initialization and refreshed by getDeviceInfo().
   * Contains id, udid, screen dimensions, and model.
   */
  deviceInfo: DeviceInfo;
  /** Fetch current device info without reading the accessibility tree; refreshes deviceInfo. */
  getDeviceInfo: () => Promise<DeviceInfo>;

  /**
   * Give the simulator its snapshot key and encryption key, restore, and resolve with the
   * restore's final state. Create the instance without `spec.snapshot` and call this before
   * changing anything on the simulator. Asking again with the same key answers with the restore
   * that already ran; another key is refused with HTTP 409. A restore that failed for its
   * encryption key may be retried with another one. The status is read from the simulator itself,
   * because these keys never reach the instance's spec.
   */
  restoreSnapshot: (options: IosSnapshotRestoreOptions) => Promise<IosSnapshotRequestStatus>;
};

/**
 * Controls the verbosity of logging in the client
 */
export type LogLevel = 'none' | 'error' | 'warn' | 'info' | 'debug';

export enum RecordingQuality {
  Q5 = 5,
  Q6 = 6,
  Q7 = 7,
  Q8 = 8,
  Q9 = 9,
  Q10 = 10,
}

/**
 * Configuration options for creating an iOS client
 */
export type InstanceClientOptions = {
  /**
   * The API URL for the instance.
   */
  apiUrl: string;
  /**
   * The token to use for authentication.
   */
  token: string;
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

// ============================================================================
// Internal Types - Message Protocol
// ============================================================================

/**
 * Generic pending request tracker
 */
type PendingRequest<T> = {
  resolve: (value: T) => void;
  reject: (reason: Error) => void;
  timeout: NodeJS.Timeout;
  transform?: (message: ServerResponse) => T;
};

/**
 * Options for a simctl execution
 */
export type SimctlOptions = {
  envFromSecret?: Record<string, string>;
  /** Disconnect from the instance when the command completes */
  disconnectOnExit?: boolean;
  /** Data written to the command's standard input, which is then closed */
  stdin?: string | Buffer;
  /**
   * Stops the command after this many milliseconds. The execution then ends with an
   * `error` event whose error is a `TimeoutError`, so `wait()` rejects.
   */
  timeoutMs?: number;
  /**
   * Stops the command when it fires. The execution then ends with an `error` event
   * carrying the signal's reason, so `wait()` rejects.
   */
  signal?: AbortSignal;
};

// Simctl uses streaming, so it's handled separately
type SimctlRequest = {
  envFromSecret?: Record<string, string>;
  type: 'simctl';
  id: string;
  args: string[];
  /** Base64 of the command's standard input */
  stdin?: string;
};

/**
 * Options for an LLDB session
 */
export type LldbOptions = {
  /** Attach to the running app with this bundle ID. */
  bundleId?: string;
  /** Attach to this process of the simulator. */
  pid?: number;
  /** Commands written to LLDB's standard input before anything sent with `write`. */
  stdin?: string | Buffer;
  /**
   * Keep standard input open for `write` and `end`. Without it LLDB runs its arguments and
   * `stdin`, then exits.
   */
  keepStdinOpen?: boolean;
  /** Disconnect from the instance when LLDB exits */
  disconnectOnExit?: boolean;
};

type LldbRequest = {
  type: 'lldb';
  id: string;
  args: string[];
  bundleId?: string;
  pid?: number;
  /** Base64 of LLDB's initial standard input */
  stdin?: string;
  keepStdinOpen?: boolean;
};

/**
 * Generic server response with optional error
 */
/** appExit as the server sends it; its logs field is an array, unlike appLogTailResult's. */
type AppExitMessage = {
  type: 'appExit';
  execId: string;
  bundleId: string;
  reason?: AppExitReason;
  crash?: AppCrashInfo;
  logs?: string[];
  logLineCount?: number;
};

/** appHang as the server sends it. */
type AppHangMessage = {
  type: 'appHang';
  execId: string;
  bundleId: string;
  hang: Omit<AppHangInfo, 'bundleId'>;
};

type ServerResponse = {
  recordingId?: string;
  state?: FoldState;
  type: string;
  id: string;
  error?: string;
  code?: string;
  written?: 'none' | 'unknown';
  // elementTree and focusedElement fields
  keyboard?: KeyboardState | null;
  modal?: ModalState | null;
  idle?: boolean;
  // Response-specific fields
  base64?: string;
  width?: number;
  height?: number;
  json?: string;
  elementLabel?: string;
  elementType?: string;
  apps?: string;
  url?: string;
  assetName?: string;
  filename?: string;
  bundleId?: string;
  files?: LsofEntry[];
  // Device info fields
  udid?: string;
  screenWidth?: number;
  screenHeight?: number;
  model?: string;
  osVersion?: string;
  orientation?: DeviceInfo['orientation'];
  displayWidth?: number;
  displayHeight?: number;
  // Simctl streaming fields
  stdout?: string;
  stderr?: string;
  exitCode?: number;
  // Log tail fields
  logs?: string;
  // App exit fields
  execId?: string;
  logLineCount?: number;
  // App log streaming fields
  lines?: string[];
  // performActions batch result fields
  results?: PerformActionResult[];
  // Keychain transfer result fields
  durationMs?: number;
  // Mock-microphone result fields
  duration?: number;
  once?: boolean;
  status?: IosMicrophoneStatus;
  // tapElement result fields
  method?: TapElementActivation;
};

/**
 * Handle for a running simctl command execution.
 *
 * This class extends EventEmitter and provides streaming access to command output.
 * Methods starting with underscore (_) are internal and should not be called directly.
 *
 * @example
 * ```typescript
 * const execution = client.simctl(['boot', 'device-id']);
 *
 * // Listen to raw output
 * execution.on('stdout', (data) => console.log(data.toString()));
 *
 * // Or listen line-by-line (more convenient for most use cases)
 * execution.on('line-stdout', (line) => console.log('Output:', line));
 * execution.on('line-stderr', (line) => console.error('Error:', line));
 *
 * execution.on('exit', (code) => console.log('Exit code:', code));
 * ```
 */
export class SimctlExecution extends EventEmitter {
  private stdoutChunks: Buffer[] = [];
  private stderrChunks: Buffer[] = [];
  private stdoutLineBuffer = '';
  private stderrLineBuffer = '';
  private exitCodeValue: number | null = null;
  private failure: Error | null = null;
  private completed = false;
  private waitPromise: Promise<{ code: number; stdout: string; stderr: string }> | null = null;
  private stopCallback: (() => void) | null = null;
  private disarmCallback: (() => void) | null = null;
  private encoding: BufferEncoding;

  public get isRunning(): boolean {
    return !this.completed;
  }

  constructor(stopCallback: () => void, { encoding = 'utf-8' }: { encoding?: BufferEncoding } = {}) {
    super();
    this.stopCallback = stopCallback;
    this.encoding = encoding;
  }

  /**
   * Register an event listener for stdout, stderr, line-stdout, line-stderr, exit, or error events.
   * @param event The event name
   * @param listener The callback function for this event
   */
  override on<E extends keyof SimctlExecutionEvents>(event: E, listener: SimctlExecutionEvents[E]): this {
    return super.on(event, listener as any);
  }

  /**
   * Register a one-time event listener that will be removed after firing once.
   * @param event The event name
   * @param listener The callback function for this event
   */
  override once<E extends keyof SimctlExecutionEvents>(event: E, listener: SimctlExecutionEvents[E]): this {
    return super.once(event, listener as any);
  }

  /**
   * Remove an event listener.
   * @param event The event name
   * @param listener The callback function to remove
   */
  override off<E extends keyof SimctlExecutionEvents>(event: E, listener: SimctlExecutionEvents[E]): this {
    return super.off(event, listener as any);
  }

  /**
   * Wait for the command to complete and get the full result.
   * This accumulates all stdout/stderr chunks in memory.
   * @returns Promise that resolves with exit code and complete output
   */
  wait(): Promise<{ code: number; stdout: string; stderr: string }> {
    if (this.waitPromise) {
      return this.waitPromise;
    }

    this.waitPromise = new Promise((resolve, reject) => {
      if (this.failure) {
        reject(this.failure);
        return;
      }
      if (this.completed) {
        resolve({
          code: this.exitCodeValue!,
          stdout: Buffer.concat(this.stdoutChunks).toString(this.encoding),
          stderr: Buffer.concat(this.stderrChunks).toString(this.encoding),
        });
        return;
      }

      this.once('exit', (code) => {
        resolve({
          code,
          stdout: Buffer.concat(this.stdoutChunks).toString(this.encoding),
          stderr: Buffer.concat(this.stderrChunks).toString(this.encoding),
        });
      });

      this.once('error', (error) => {
        reject(error);
      });
    });

    return this.waitPromise;
  }

  /**
   * Stop the running command on the simulator. The execution then ends with an `exit` event,
   * and `wait()` resolves with the exit code of the stopped command. Its timeout and signal no
   * longer apply.
   */
  stop(): void {
    this.disarm();
    if (this.stopCallback) {
      this.stopCallback();
    }
  }

  /** @internal - Runs once, when the execution is stopped, exits or fails */
  _onDisarm(callback: () => void): void {
    this.disarmCallback = callback;
  }

  private disarm(): void {
    this.disarmCallback?.();
    this.disarmCallback = null;
  }

  private markEnded(): void {
    this.completed = true;
    this.disarm();
  }

  /** @internal - Handle stdout data from server */
  _handleStdout(data: Buffer): void {
    this.stdoutChunks.push(data);
    this.emit('stdout', data);

    // Process line-by-line
    this.stdoutLineBuffer += data.toString(this.encoding);
    const lines = this.stdoutLineBuffer.split('\n');
    // Keep the last incomplete line in the buffer
    this.stdoutLineBuffer = lines.pop() || '';

    // Emit complete lines
    for (const line of lines) {
      this.emit('line-stdout', line);
    }
  }

  /** @internal - Handle stderr data from server */
  _handleStderr(data: Buffer): void {
    this.stderrChunks.push(data);
    this.emit('stderr', data);

    // Process line-by-line
    this.stderrLineBuffer += data.toString(this.encoding);
    const lines = this.stderrLineBuffer.split('\n');
    // Keep the last incomplete line in the buffer
    this.stderrLineBuffer = lines.pop() || '';

    // Emit complete lines
    for (const line of lines) {
      this.emit('line-stderr', line);
    }
  }

  /** @internal - Handle exit code from server */
  _handleExit(code: number): void {
    if (this.completed) return;

    // Emit any remaining partial lines before exit
    if (this.stdoutLineBuffer) {
      this.emit('line-stdout', this.stdoutLineBuffer);
      this.stdoutLineBuffer = '';
    }
    if (this.stderrLineBuffer) {
      this.emit('line-stderr', this.stderrLineBuffer);
      this.stderrLineBuffer = '';
    }

    this.exitCodeValue = code;
    this.markEnded();
    this.emit('exit', code);
  }

  /** @internal - Handle errors from server or connection */
  _handleError(error: Error): void {
    // An execution ends once: a late send failure after a stop must not emit a second error.
    if (this.completed) return;
    this.failure = error;
    this.markEnded();
    this.emit('error', error);
  }
}

/**
 * Handle for a running LLDB session. It streams output like a simctl execution, and takes
 * commands on standard input when the session was started with `keepStdinOpen`.
 *
 * @example
 * ```typescript
 * const session = client.lldb([], { bundleId: 'com.example.app', keepStdinOpen: true });
 * session.on('stdout', (data) => process.stdout.write(data));
 * session.write('bt\n');
 * session.end(); // LLDB detaches and exits once it has read everything
 * await session.wait();
 * ```
 */
export class LldbExecution extends SimctlExecution {
  private sendInput: (data: Buffer | undefined, close: boolean, sequence: number) => void;
  private started = false;
  private held: Array<[Buffer | undefined, boolean, number]> = [];
  private sequence = 0;

  constructor(
    stopCallback: () => void,
    sendInput: (data: Buffer | undefined, close: boolean, sequence: number) => void,
  ) {
    super(stopCallback);
    this.sendInput = sendInput;
  }

  /** Write to LLDB's standard input. End each command with a newline. */
  write(data: string | Buffer): void {
    this.input(Buffer.from(data), false);
  }

  /** Close LLDB's standard input. LLDB detaches from the process and exits. */
  end(): void {
    this.input(undefined, true);
  }

  // The instance drops input for a session it has not started yet, so input waits for the
  // session's first frame. Each write is numbered: the instance handles the messages of a
  // connection concurrently and uses the number to apply them in order.
  private input(data: Buffer | undefined, close: boolean): void {
    const sequence = this.sequence++;
    if (this.started) {
      this.sendInput(data, close, sequence);
    } else {
      this.held.push([data, close, sequence]);
    }
  }

  /** @internal - The instance sent the session's first frame, so LLDB is reading its input */
  _handleStarted(): void {
    if (this.started) return;
    this.started = true;
    for (const [data, close, sequence] of this.held.splice(0)) {
      this.sendInput(data, close, sequence);
    }
  }
}

export type PerformanceStreamOptions = {
  /** The instance's status.apiUrl. */
  apiUrl: string;
  /** The instance token. */
  token: string;
  onSample: (sample: PerformanceSample) => void;
  /**
   * Called after each connection's replay of recent samples, the first and every reconnect, so
   * later samples are live. Runtimes that predate the signal never call it.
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
 * Tails the running apps' {@link PerformanceSample}s with only the instance's apiUrl and token,
 * without the WebSocket an {@link InstanceClient} opens. On connect the instance replays its
 * recent samples, then sends new ones; call the returned function to stop.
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

/** Where an instance's runtime answers, and the token it accepts. */
export type InstanceAddress = {
  /** The instance's status.apiUrl. */
  apiUrl: string;
  /** The instance token. */
  token: string;
};

// The instance ends a profiling tool that overruns `serverSeconds`; the extra ten seconds
// let its own answer arrive before this side gives up.
async function profileApp<T>(
  address: InstanceAddress,
  operation: string,
  path: string,
  body: object,
  serverSeconds: number,
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), (serverSeconds + 10) * 1000);
  try {
    const response = await nodeProxyTransport.fetch(`${address.apiUrl}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${address.token}`,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    } as any);
    if (response.status === 404) {
      throw new AppProfilingUnavailableError();
    }
    if (!response.ok) {
      const text = await response.text();
      // The instance answers JSON with a message; a proxy in between may answer anything.
      let message: string | undefined;
      try {
        message = (JSON.parse(text) as { message?: string }).message;
      } catch {}
      message ||= `${operation} failed: ${response.status} ${text.trim().slice(0, 200)}`.trim();
      throw Object.assign(new Error(message), { status: response.status, body: text });
    }
    return (await response.json()) as T;
  } catch (err) {
    if (controller.signal.aborted) {
      throw new Error(`${operation} got no answer from the instance within ${serverSeconds + 10} seconds`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Samples a running app's call stacks with only the instance's apiUrl and token, without the
 * WebSocket an {@link InstanceClient} opens. It behaves as {@link InstanceClient.sampleStacks}.
 */
export async function sampleStacks(options: SampleStacksOptions & InstanceAddress): Promise<StackSample> {
  const durationSeconds = options.durationSeconds ?? 5;
  if (!Number.isInteger(durationSeconds) || durationSeconds < 1 || durationSeconds > 30) {
    throw new Error('durationSeconds must be an integer between 1 and 30');
  }
  return profileApp(
    options,
    'sampleStacks',
    '/performance/stacks',
    { bundleId: options.bundleId, durationSeconds },
    durationSeconds + 30,
  );
}

/**
 * Reports a running app's memory with only the instance's apiUrl and token, without the
 * WebSocket an {@link InstanceClient} opens. It behaves as {@link InstanceClient.memoryReport}.
 */
export async function memoryReport(options: MemoryReportOptions & InstanceAddress): Promise<MemoryReport> {
  // The instance runs three tools, each with a minute to finish.
  return profileApp(options, 'memoryReport', '/performance/memory', { bundleId: options.bundleId }, 180);
}

/**
 * Creates a client for interacting with a Limrun iOS instance
 * @param options Configuration options including webrtcUrl, token and log level
 * @returns An InstanceClient for controlling the instance
 */
export async function createInstanceClient(options: InstanceClientOptions): Promise<InstanceClient> {
  const logLevel = options.logLevel ?? 'info';
  // Set once the signaling socket opens, before any method can run.
  let transport!: SignalingTransport;

  // Simctl uses streaming, so it needs separate handling
  const simctlExecutions: Map<string, SimctlExecution> = new Map();

  // Server notifications are keyed by notification type and that type's
  // identifier field. They intentionally survive transient WebSocket reconnects.
  // appExit handlers are one-shot; appHang handlers stay until their watch stops.
  type ServerNotificationHandler = (message: ServerResponse) => Promise<void>;
  const serverNotifications: Map<string, Map<string, ServerNotificationHandler>> = new Map();

  const xcrunShimCleanups: Array<() => Promise<void>> = [];
  const httpProxyCleanups: Array<() => Promise<void>> = [];

  // Logger functions
  const logger = {
    debug: (...args: any[]) => {
      if (logLevel === 'debug') console.log(...args);
    },
    info: (...args: any[]) => {
      if (logLevel === 'info' || logLevel === 'debug') console.log(...args);
    },
    warn: (...args: any[]) => {
      if (logLevel === 'warn' || logLevel === 'info' || logLevel === 'debug') console.warn(...args);
    },
    error: (...args: any[]) => {
      if (logLevel !== 'none') console.error(...args);
    },
  };

  const failExecutions = (reason: string): void => {
    simctlExecutions.forEach((execution) => execution._handleError(new Error(reason)));
    simctlExecutions.clear();
  };

  const cleanupClientResources = (): void => {
    const shimCleanups = xcrunShimCleanups.splice(0);
    for (const closeShim of shimCleanups) {
      closeShim().catch((error) => logger.warn('Failed to close xcrun shim:', error));
    }
    const proxyCleanups = httpProxyCleanups.splice(0);
    for (const closeProxy of proxyCleanups) {
      closeProxy().catch((error) => logger.warn('Failed to close HTTP proxy:', error));
    }
  };

  const registerServerNotification = (
    type: string,
    notificationId: string,
    handler: ServerNotificationHandler,
  ): void => {
    const handlers = serverNotifications.get(type) ?? new Map<string, ServerNotificationHandler>();
    handlers.set(notificationId, handler);
    serverNotifications.set(type, handlers);
  };

  const takeServerNotification = (
    type: string,
    notificationId: string,
  ): ServerNotificationHandler | undefined => {
    const handlers = serverNotifications.get(type);
    if (!handlers) {
      return undefined;
    }

    const handler = handlers.get(notificationId);
    if (!handler) {
      return undefined;
    }

    handlers.delete(notificationId);
    if (handlers.size === 0) {
      serverNotifications.delete(type);
    }
    return handler;
  };

  const getServerNotification = (
    type: string,
    notificationId: string,
  ): ServerNotificationHandler | undefined => serverNotifications.get(type)?.get(notificationId);

  const deleteServerNotification = (type: string, notificationId: string): void => {
    const handlers = serverNotifications.get(type);
    if (!handlers) {
      return;
    }
    handlers.delete(notificationId);
    if (handlers.size === 0) {
      serverNotifications.delete(type);
    }
  };

  const clearServerNotifications = (): void => {
    serverNotifications.clear();
  };

  {
    // Generate unique request ID
    const generateId = (): string => {
      return `ts-client-${Date.now()}-${Math.random().toString(36).substring(7)}`;
    };

    const redactRequestForDebug = (request: Record<string, unknown>): Record<string, unknown> => {
      if (request['type'] !== 'launchApp') {
        return request;
      }

      const runtime = request['runtime'] as LaunchAppRuntime | undefined;
      return {
        type: request['type'],
        id: request['id'],
        execId: request['execId'],
        bundleId: request['bundleId'],
        mode: request['mode'],
        runtime: runtime ? { kind: runtime.kind, version: runtime.version } : undefined,
      };
    };

    // A failed batch reports its error at the top level; the failing action's result carries the code.
    const commandError = (message: ServerResponse): CommandError => {
      const failedAction = message.results?.find((result) => result.error);
      const source = failedAction ?? message;
      return new CommandError(message.error!, source.code, source.written);
    };

    const sendRequest = <T>(
      type: string,
      params: Record<string, unknown> = {},
      transform?: (message: ServerResponse) => T,
      timeoutMs: number = 30000,
    ): Promise<T> => transport.request<T>(type, params, transform as any, timeoutMs);

    const splitAppLogTail = (logs: string): string[] => {
      if (logs.length === 0) {
        return [];
      }
      return logs.split(/\r?\n/);
    };

    const handleAppExit = (message: ServerResponse): boolean => {
      if (message.type !== 'appExit') {
        return false;
      }

      const { execId, bundleId } = message;
      if (typeof execId !== 'string' || typeof bundleId !== 'string') {
        logger.warn('Received malformed appExit message:', message);
        return true;
      }

      // Launches and watchApp end at the exit; monitors keep their handler until stopped.
      const notification =
        takeServerNotification('appExit', execId) ?? getServerNotification('monitorExit', execId);
      if (!notification) {
        logger.debug(`Received appExit for unknown or already handled execId: ${execId}`);
        return true;
      }

      void notification(message).catch((error) => {
        logger.error(`Error processing appExit notification for execId ${execId}:`, error);
      });

      return true;
    };

    const handleAppHang = (message: ServerResponse): boolean => {
      if (message.type !== 'appHang') {
        return false;
      }
      const { execId, bundleId, hang } = message as unknown as AppHangMessage;
      if (typeof execId !== 'string' || typeof bundleId !== 'string' || typeof hang !== 'object' || !hang) {
        logger.warn('Received malformed appHang message:', message);
        return true;
      }
      const notification = getServerNotification('appHang', execId);
      if (!notification) {
        logger.debug(`Received appHang for unknown or stopped execId: ${execId}`);
        return true;
      }
      void notification(message).catch((error) => {
        logger.error(`Error processing appHang notification for execId ${execId}:`, error);
      });
      return true;
    };

    // Response handlers - transform raw responses to typed results
    const responseHandlers: Record<string, (msg: ServerResponse) => unknown> = {
      screenshotResult: (msg) => ({
        base64: msg.base64!,
        width: msg.width!,
        height: msg.height!,
      }),
      elementTreeResult: (msg) => parseElementTree(msg.json ?? '[]'),
      tapResult: () => undefined,
      tapElementResult: (msg) => ({
        elementLabel: msg.elementLabel,
        elementType: msg.elementType,
        method: msg.method,
      }),
      incrementElementResult: (msg) => ({ elementLabel: msg.elementLabel }),
      decrementElementResult: (msg) => ({ elementLabel: msg.elementLabel }),
      setElementValueResult: (msg) => ({ elementLabel: msg.elementLabel }),
      typeTextResult: () => undefined,
      pressKeyResult: () => undefined,
      toggleKeyboardResult: () => undefined,
      launchAppResult: () => undefined,
      terminateAppResult: () => undefined,
      watchAppResult: () => undefined,
      monitorAppResult: () => undefined,
      unwatchAppResult: () => undefined,
      appLogTailResult: (msg) => msg.logs ?? '',
      listAppsResult: (msg) => JSON.parse(msg.apps || '[]') as InstalledApp[],
      listOpenFilesResult: (msg) => msg.files || [],
      deviceInfoResult: (msg) => ({
        udid: msg.udid!,
        screenWidth: msg.screenWidth!,
        screenHeight: msg.screenHeight!,
        model: msg.model!,
        osVersion: msg.osVersion,
        orientation: msg.orientation,
        displayWidth: msg.displayWidth,
        displayHeight: msg.displayHeight,
      }),
      openUrlResult: () => undefined,
      appInstallationResult: (msg) => ({
        ...(msg.assetName !== undefined && { assetName: msg.assetName }),
        url: msg.url || '',
        bundleId: msg.bundleId || '',
      }),
      keychainExportResult: () => undefined,
      resetKeychainResult: () => undefined,
      setPermissionResult: () => undefined,
      getPermissionResult: (msg) => (msg as unknown as { status: PermissionStatus }).status,
      restartServicesResult: () => undefined,
      keychainImportResult: (msg): KeychainRestoreResult => ({
        durationMs: msg.durationMs ?? 0,
      }),
      startVideoRecordingResult: () => undefined,
      startVideoRecordingSessionResult: (msg) => ({ recordingId: msg.recordingId }),
      stopVideoRecordingSessionResult: (msg) => ({ recordingId: msg.recordingId }),
      startSpeakerRecordingResult: (msg) => ({ recordingId: msg.recordingId }),
      stopSpeakerRecordingResult: (msg) => ({ recordingId: msg.recordingId }),
      stopVideoRecordingResult: () => undefined,
      startAppLogCaptureResult: () => undefined,
      stopAppLogCaptureResult: () => undefined,
      startEventCaptureResult: () => undefined,
      stopEventCaptureResult: () => undefined,
      startPerformanceCaptureResult: () => undefined,
      stopPerformanceCaptureResult: () => undefined,
      cameraControlResult: () => undefined,
      playOnMicrophoneResult: (msg): IosPlayOnMicrophoneResult => ({
        duration: msg.duration ?? 0,
        once: msg.once ?? false,
      }),
      stopMicrophonePlaybackResult: () => undefined,
      microphoneStatusResult: (msg): IosMicrophoneStatus => msg.status ?? { source: 'silence' },
      setOrientationResult: () => undefined,
      foldStateResult: (msg) => msg.state ?? null,
      scrollResult: () => undefined,
      performActionsResult: (msg): PerformActionsResult => ({
        results: msg.results ?? [],
      }),
      xcrunResult: (msg): CommandResult => ({
        stdout: msg.stdout ? Buffer.from(msg.stdout, 'base64').toString('utf-8') : '',
        stderr: msg.stderr ? Buffer.from(msg.stderr, 'base64').toString('utf-8') : '',
        exitCode: msg.exitCode ?? -1,
      }),
      xcodebuildResult: (msg): CommandResult => ({
        stdout: msg.stdout ? Buffer.from(msg.stdout, 'base64').toString('utf-8') : '',
        stderr: msg.stderr ? Buffer.from(msg.stderr, 'base64').toString('utf-8') : '',
        exitCode: msg.exitCode ?? -1,
      }),
    };

    // ========================================================================
    // Client Methods - using centralized sendRequest
    // ========================================================================

    const screenshot = (options: ScreenshotOptions = {}): Promise<ScreenshotData> => {
      return sendRequest<ScreenshotData>('screenshot', options);
    };

    // An idle wait runs on the server before it answers, so the request waits for it too.
    const elementTreeTimeoutMs = (options: ElementTreeOptions) =>
      30_000 + (options.waitForIdleTimeoutMs ?? 0);

    const elementTree = (
      point?: AccessibilityPoint,
      options: ElementTreeOptions = {},
    ): Promise<ElementTree> => {
      return sendRequest<ElementTree>(
        'elementTree',
        { point, ...options },
        undefined,
        elementTreeTimeoutMs(options),
      );
    };

    const elementTreeRaw = (
      point?: AccessibilityPoint,
      options: ElementTreeOptions = {},
    ): Promise<string> => {
      return sendRequest<string>(
        'elementTree',
        { point, ...options },
        (msg) => msg.json ?? '',
        elementTreeTimeoutMs(options),
      );
    };

    const readElementTree = (
      point?: AccessibilityPoint,
      options: ElementTreeOptions = {},
    ): Promise<ElementTreeRead> => {
      return sendRequest<ElementTreeRead>(
        'elementTree',
        { point, ...options },
        (msg) => {
          const read: ElementTreeRead = { tree: parseElementTree(msg.json ?? '[]') };
          // Absent and null differ: null answers "none", absent means the read does not report it.
          if (msg.keyboard !== undefined) read.keyboard = msg.keyboard;
          if (msg.modal !== undefined) read.modal = msg.modal;
          if (msg.idle !== undefined) read.idle = msg.idle;
          return read;
        },
        elementTreeTimeoutMs(options),
      );
    };

    const focusedElement = (): Promise<FocusedElement> => {
      return sendRequest<FocusedElement>('focusedElement', {}, (msg) => ({
        element: msg.json ? (JSON.parse(msg.json) as ElementTreeNode) : null,
        keyboard: msg.keyboard ?? null,
      }));
    };

    const tap = (x: number, y: number): Promise<void> => {
      // Connection-time dimensions can describe a different panel or orientation.
      // Native-point taps leave geometry selection to the server.
      return sendRequest<void>('tap', { x, y });
    };

    /**
     * Tap at coordinates with explicit screen size.
     * Use this when coordinates are in a different coordinate space than the device's native dimensions.
     * @param x - X coordinate in the provided screen coordinate space
     * @param y - Y coordinate in the provided screen coordinate space
     * @param screenWidth - Width of the coordinate space
     * @param screenHeight - Height of the coordinate space
     */
    const tapWithScreenSize = (
      x: number,
      y: number,
      screenWidth: number,
      screenHeight: number,
    ): Promise<void> => {
      return sendRequest<void>('tap', { x, y, screenWidth, screenHeight });
    };

    const tapElementOnce = (
      selector: AccessibilitySelector,
      options?: TapElementOptions,
    ): Promise<TapElementResult> => {
      return sendRequest<TapElementResult>(
        'tapElement',
        { selector, activate: options?.activate },
        undefined,
        options?.timeoutMs ?? TAP_ELEMENT_TIMEOUT_MS,
      );
    };

    // The server fails absent selectors fast with the element_not_found code. The phrases cover
    // servers that predate codes: the first is the fail-fast phrase the e2e suite pins, and the
    // other two are pre-fail-fast servers, whose touch path reports a miss after its own sweep
    // ("was not found on screen") and whose ax path reports "not found for selector".
    const isAbsentSelectorError = (error: unknown): boolean => {
      if (error instanceof CommandError && error.code === 'element_not_found') return true;
      const message = error instanceof Error ? error.message : String(error);
      return /matched nothing in the accessibility tree|was not found on screen after scrolling|Accessibility element not found for selector/.test(
        message,
      );
    };

    const tapElement = async (
      selector: AccessibilitySelector,
      options?: TapElementOptions,
    ): Promise<TapElementResult> => {
      if (!options?.scrollSearch) {
        return tapElementOnce(selector, options);
      }
      // Client-side scroll search: page down, then back up past the start,
      // retrying per page. Each attempt costs one server tree read; the
      // budget and cancellation live here, not on the server. timeoutMs is
      // the TOTAL budget for the search; each attempt gets what remains.
      // Mirrors the server's in-tree scroll-into-view paging scheme
      // (limsimulator+interaction.swift scrollScanForMatch: 3 down/6 up,
      // 0.6 page, 0.85/0.15 drag start); tune both together.
      if (!cachedDeviceInfo) {
        throw new Error('Device info not available yet; wait for client connection to be established.');
      }
      const deadline = Date.now() + (options.timeoutMs ?? TAP_ELEMENT_TIMEOUT_MS);
      const attempt = () =>
        tapElementOnce(selector, { ...options, timeoutMs: Math.max(1, deadline - Date.now()) });
      let lastError: unknown;
      try {
        return await attempt();
      } catch (error) {
        if (!isAbsentSelectorError(error)) throw error;
        lastError = error;
      }
      // No coordinate: deviceInfo reports portrait dimensions only, so an
      // anchored drag lands in the wrong place in landscape. The server
      // starts center-screen in rotated space, which halves the effective
      // page but stays correct in every orientation.
      let pageHeight = cachedDeviceInfo.screenHeight;
      let display: DuoDisplay | undefined;
      if (cachedDeviceInfo.model === 'iPhone Duo') {
        const state = await getFoldState();
        const activeDisplays = state?.displays.filter((candidate) => candidate.active) ?? [];
        if (activeDisplays.length !== 1) {
          throw new Error(
            'Scroll search requires exactly one active Duo display; retry after the fold settles.',
          );
        }
        const active = activeDisplays[0]!;
        display = active.id;
        const rotated = active.orientation === 3 || active.orientation === 4;
        pageHeight = (rotated ? active.width : active.height) / active.scale;
      }
      const pagePixels = Math.round(pageHeight * 0.6);
      for (const [direction, count] of [
        ['down', 3],
        ['up', 6],
      ] as const) {
        for (let page = 0; page < count; page += 1) {
          if (Date.now() >= deadline) break;
          await scroll(direction, pagePixels, display ? { display } : undefined);
          // Let lazily-materializing cells appear before re-reading.
          await sleep(300);
          try {
            return await attempt();
          } catch (error) {
            if (!isAbsentSelectorError(error)) throw error;
            lastError = error;
          }
        }
      }
      const message = lastError instanceof Error ? lastError.message : String(lastError);
      throw new Error(`${message} (after client-side scroll search)`);
    };

    const incrementElement = (selector: AccessibilitySelector): Promise<ElementResult> => {
      return sendRequest<ElementResult>('incrementElement', { selector });
    };

    const decrementElement = (selector: AccessibilitySelector): Promise<ElementResult> => {
      return sendRequest<ElementResult>('decrementElement', { selector });
    };

    const setElementValue = (text: string, selector?: AccessibilitySelector): Promise<ElementResult> => {
      // No selector targets the focused element; the server resolves it.
      // JSON IPC turns undefined into null, so normalize back: the payload
      // must omit the selector key, not send null.
      const target = selector ?? undefined;
      return sendRequest<ElementResult>('setElementValue', {
        text,
        selector: target,
        focused: target ? undefined : true,
      });
    };

    // Every ax* method goes over the one axPerform message.
    const sendAxPerform = <T>(
      action: string,
      params: Record<string, unknown>,
      transform: (message: ServerResponse) => T,
      timeoutMs = 30_000,
    ): Promise<T> => sendRequest<T>('axPerform', { action, ...params }, transform, timeoutMs);
    const sendAxAction = (action: string, params: Record<string, unknown>): Promise<AxResult> =>
      sendAxPerform(action, params, (msg): AxResult => {
        const element = (msg as Record<string, unknown>)['element'] as ElementTreeNode | null | undefined;
        return element ? { element } : {};
      });
    const axAction = (selector: AccessibilitySelector, action: AxStandardAction) =>
      sendAxAction(action, { selector });
    const axWaitForElement = (
      selector: AccessibilitySelector,
      options?: AxWaitOptions,
    ): Promise<ElementTreeNode | null> => {
      const timeoutMs = options?.timeoutMs ?? 10_000;
      return sendAxPerform(
        'waitForElement',
        { selector, ...(options?.gone && { gone: true }), timeoutMs },
        (msg) => ((msg as Record<string, unknown>)['element'] as ElementTreeNode | null | undefined) ?? null,
        // The simulator waits before it answers, so the request waits for it too.
        30_000 + timeoutMs,
      );
    };

    const typeText = (text: string, pressEnter?: boolean, options?: TypeTextOptions): Promise<void> => {
      // Sent only when false so legacy payloads stay byte-identical.
      const requireFocus = options?.requireFocus === false ? false : undefined;
      return sendRequest<void>('typeText', { text, pressEnter, requireFocus });
    };

    const pressKey = (key: string, modifiers?: string[]): Promise<void> => {
      return sendRequest<void>('pressKey', { key, modifiers });
    };

    const toggleKeyboard = (): Promise<void> => {
      return sendRequest<void>('toggleKeyboard');
    };

    const launchApp = async (
      bundleId: string,
      modeOrOptions?: LaunchAppMode | LaunchAppOptions,
    ): Promise<void> => {
      const launchOptions: LaunchAppOptions =
        typeof modeOrOptions === 'string' ? { mode: modeOrOptions } : modeOrOptions ?? {};
      const requestedMode =
        typeof modeOrOptions === 'object' ?
          (modeOrOptions as { mode?: LaunchAppMode }).mode
        : launchOptions.mode;
      if (launchOptions.runtime && requestedMode === 'ForegroundIfRunning') {
        throw new Error(
          'launchApp runtime launches require RelaunchIfRunning so runtime injection is applied.',
        );
      }
      const hasEnvironment =
        Object.keys(launchOptions.env ?? {}).length > 0 ||
        Object.keys(launchOptions.envFromSecret ?? {}).length > 0;
      const mode =
        launchOptions.runtime ? 'RelaunchIfRunning' : (
          launchOptions.mode ?? (hasEnvironment ? 'RelaunchIfRunning' : undefined)
        );
      const { onExit, onHang } = launchOptions;
      const execId = onExit || onHang ? generateId() : undefined;
      if (execId) {
        const exitHandler = onExit ? appExitHandler(execId, onExit) : undefined;
        if (onHang) registerServerNotification('appHang', execId, appHangHandler(execId, onHang));
        // The launch's hang reports end with its exit.
        registerServerNotification('appExit', execId, async (message) => {
          deleteServerNotification('appHang', execId);
          await exitHandler?.(message);
        });
      }
      try {
        await sendRequest<void>(
          'launchApp',
          {
            bundleId,
            mode,
            runtime: launchOptions.runtime,
            env: launchOptions.env,
            envFromSecret: launchOptions.envFromSecret,
            execId,
            // Sent only with onHang so other launches stay byte-identical.
            hangs: onHang ? true : undefined,
          },
          undefined,
          90000,
        );
      } catch (error) {
        if (execId) {
          deleteServerNotification('appExit', execId);
          deleteServerNotification('appHang', execId);
        }
        throw error;
      }
    };

    /** Delivers one appExit to the callback, fetching the logs from servers that predate inline logs. */
    const appExitHandler =
      (execId: string, onExit: LaunchAppExitCallback): ServerNotificationHandler =>
      async (response) => {
        const message = response as unknown as AppExitMessage;
        let logs: string[] = [];
        if (Array.isArray(message.logs)) {
          logs = message.logs.map(String);
        } else if (Number.isInteger(message.logLineCount) && (message.logLineCount ?? 0) > 0) {
          try {
            logs = splitAppLogTail(
              await sendRequest<string>('appLogTail', {
                bundleId: message.bundleId,
                lines: message.logLineCount,
              }),
            );
          } catch (error) {
            logger.error(`Failed to fetch app logs for exit execId ${execId}:`, error);
          }
        }
        const info: AppExitInfo = {
          bundleId: message.bundleId,
          // Servers before exit reasons only reported that the app ended.
          reason: message.reason ?? 'exit',
          ...(message.crash ? { crash: message.crash } : {}),
        };
        try {
          await onExit(logs, info);
        } catch (error) {
          logger.error(`Error in onExit callback for execId ${execId}:`, error);
        }
      };

    const watchApp = async (bundleId: string, onExit: LaunchAppExitCallback): Promise<AppWatch> => {
      const execId = generateId();
      registerServerNotification('appExit', execId, appExitHandler(execId, onExit));
      try {
        await sendRequest<void>('watchApp', { bundleId, execId });
      } catch (error) {
        deleteServerNotification('appExit', execId);
        throw error;
      }
      return {
        execId,
        stop: async () => {
          deleteServerNotification('appExit', execId);
          await sendRequest<void>('unwatchApp', { execId });
        },
      };
    };

    /** Delivers each appHang of a launch or hang watch to the callback. */
    const appHangHandler =
      (execId: string, onHang: AppHangCallback): ServerNotificationHandler =>
      async (response) => {
        const { hang, bundleId } = response as unknown as AppHangMessage;
        try {
          await onHang({ ...hang, bundleId });
        } catch (error) {
          logger.error(`Error in onHang callback for execId ${execId}:`, error);
        }
      };

    const monitorApp = async (
      bundleId: string,
      { onExit, onHang }: AppMonitorCallbacks,
    ): Promise<AppWatch> => {
      const execId = generateId();
      const forget = () => {
        deleteServerNotification('monitorExit', execId);
        deleteServerNotification('appHang', execId);
      };
      if (onExit) registerServerNotification('monitorExit', execId, appExitHandler(execId, onExit));
      if (onHang) registerServerNotification('appHang', execId, appHangHandler(execId, onHang));
      try {
        // Simulators that predate monitors never answer, so the wait stays short.
        await sendRequest<void>('monitorApp', { bundleId, execId }, undefined, 10_000);
      } catch (error) {
        forget();
        throw error;
      }
      return {
        execId,
        stop: async () => {
          forget();
          await sendRequest<void>('unwatchApp', { execId });
        },
      };
    };

    const terminateApp = (bundleId: string): Promise<void> => {
      return sendRequest<void>('terminateApp', { bundleId });
    };

    const appLogTail = (bundleId: string, lines: number): Promise<string> => {
      return sendRequest<string>('appLogTail', { bundleId, lines });
    };

    const streamAppLog = (bundleId: string): LogStream => {
      // The instance serves app logs as server-sent events; appLogTail stays on signaling.
      return new LogStream({ apiUrl: options.apiUrl, token: options.token, bundleId });
    };

    const streamSyslog = (): LogStream => {
      const id = generateId();
      const subscribeMessage = { type: 'streamSyslog', id };
      return new LogStream(transport.url, subscribeMessage, 'streamSyslogTerminate', id);
    };

    const listApps = (): Promise<InstalledApp[]> => {
      return sendRequest<InstalledApp[]>('listApps');
    };

    const openUrl = (url: string): Promise<void> => {
      return sendRequest<void>('openUrl', { url });
    };

    const installApp = (
      source: AssetSource,
      options?: AppInstallationOptions,
    ): Promise<AppInstallationResult> => {
      return sendRequest<AppInstallationResult>(
        'appInstallation',
        {
          ...assetSourceFields(source),
          md5: options?.md5,
          launchMode: options?.launchMode,
        },
        undefined,
        options?.timeoutMs ?? 120_000,
      );
    };

    const saveKeychain = async (keychainOptions: { url: string }): Promise<void> => {
      if ('encryptionKey' in keychainOptions)
        throw new Error('Keychain encryption is no longer supported. Omit encryptionKey.');
      await sendRequest<void>('exportKeychain', { url: keychainOptions.url }, undefined, 120_000);
    };

    const restoreKeychain = async (keychainOptions: { url: string }): Promise<KeychainRestoreResult> => {
      if ('encryptionKey' in keychainOptions)
        throw new Error('Keychain encryption is no longer supported. Omit encryptionKey.');
      return sendRequest<KeychainRestoreResult>(
        'importKeychain',
        { url: keychainOptions.url },
        undefined,
        120_000,
      );
    };

    const setDuoOrientation = (orientation: DuoOrientation): Promise<FoldState> => {
      if (!['portrait', 'pud', 'landscape-left', 'landscape-right'].includes(orientation))
        return Promise.reject(new RangeError('Invalid iPhone Duo orientation'));
      return sendRequest('setDuoOrientation', { orientation });
    };
    const screenshotDisplay = (
      display: 'outer' | 'inner',
      options?: ScreenshotOptions,
    ): Promise<ScreenshotData> => sendRequest('screenshotDisplay', { display, ...options });
    const tapDisplay = (display: 'outer' | 'inner', x: number, y: number): Promise<void> =>
      sendRequest('tapDisplay', { display, x, y });
    const getFoldState = (): Promise<FoldState | null> => sendRequest('getFoldState');
    const setHingeAngle = (angleDegrees: number): Promise<FoldState> => {
      if (!Number.isFinite(angleDegrees) || angleDegrees < 0 || angleDegrees > 180) {
        return Promise.reject(new RangeError('Hinge angle must be between 0 and 180 degrees'));
      }
      return sendRequest('setHingeAngle', { angleDegrees });
    };

    const setOrientation = (orientation: DeviceOrientation): Promise<void> => {
      return sendRequest<void>('setOrientation', { orientation });
    };

    const resetKeychain = (): Promise<void> => {
      return sendRequest<void>('resetKeychain', {}, undefined, 120_000);
    };

    const setPermission = (
      bundleId: string,
      service: PrivacyService,
      status: PermissionStatus,
    ): Promise<void> => {
      // A notifications change waits for SpringBoard to restart.
      return sendRequest<void>('setPermission', { bundleId, service, status }, undefined, 60_000);
    };

    const getPermission = (
      bundleId: string,
      service: Exclude<PrivacyService, 'notifications'>,
    ): Promise<PermissionStatus> => {
      return sendRequest<PermissionStatus>('getPermission', { bundleId, service });
    };

    const restartServices = (services: RestartableService[]): Promise<void> => {
      return sendRequest<void>('restartServices', { services }, undefined, 60_000);
    };

    const scroll = (
      direction: 'up' | 'down' | 'left' | 'right',
      pixels: number,
      options?: { coordinate?: [number, number]; momentum?: number; display?: DuoDisplay },
    ): Promise<void> => {
      return sendRequest<void>('scroll', {
        direction,
        pixels,
        coordinate: options?.coordinate,
        momentum: options?.momentum,
        display: options?.display,
      });
    };

    const performActions = (
      actions: PerformAction[],
      options?: { timeoutMs?: number; display?: DuoDisplay },
    ): Promise<PerformActionsResult> => {
      // Batch duration is unbounded (user-supplied `wait` durations, plus
      // per-action server work), so we grow the timeout with the batch
      // rather than sticking to sendRequest's 30s default.
      const waitMs = actions.reduce((acc, a) => acc + (a.type === 'wait' ? Math.max(0, a.durationMs) : 0), 0);
      const timeoutMs = options?.timeoutMs ?? 30_000 + waitMs + actions.length * 2_000;
      return sendRequest<PerformActionsResult>(
        'performActions',
        { actions, display: options?.display },
        undefined,
        timeoutMs,
      );
    };

    const recordingRequest = (opts?: RecordingOptions) => {
      if (
        opts?.quality !== undefined &&
        (!Number.isInteger(opts.quality) || opts.quality < 5 || opts.quality > 10)
      ) {
        throw new Error('quality must be one of: 5, 6, 7, 8, 9, 10');
      }
      return {
        ...persistFields(opts?.persist),
        quality: opts?.quality,
        display: opts?.display,
        touchIndicators: opts?.touchIndicators,
        audio: opts?.audio,
      };
    };

    const startRecording: InstanceClient['startRecording'] = async (opts) => {
      await sendRequest<void>('startVideoRecording', recordingRequest(opts));
    };

    const startRecordingSession: InstanceClient['startRecordingSession'] = async (opts) => {
      if (opts?.recordingId !== undefined) validateRecordingId(opts.recordingId);
      const result = await sendRequest<{ recordingId: string }>('startVideoRecordingSession', {
        ...recordingRequest(opts),
        recordingId: opts?.recordingId,
      });
      validateRecordingId(result.recordingId);
      return result.recordingId;
    };

    const stopRecordingSession: InstanceClient['stopRecordingSession'] = async (recordingId, saveTo = {}) => {
      if (recordingId !== undefined) validateRecordingId(recordingId);
      const result = await sendRequest<{ recordingId?: string }>(
        'stopVideoRecordingSession',
        {
          recordingId,
          upload: saveTo.presignedUrl ? { presignedUrl: saveTo.presignedUrl } : undefined,
        },
        undefined,
        180_000,
      );
      const stoppedId = result.recordingId ?? recordingId;
      if (stoppedId === undefined) throw new Error('Runtime did not return the stopped recordingId');
      const legacy = recordingId === undefined && stoppedId === 'legacy:recording';
      if (!legacy) validateRecordingId(stoppedId);
      const downloadUrl = buildDownloadUrl(options.apiUrl, legacy ? undefined : stoppedId);
      if (saveTo.localPath) {
        await downloadFileToLocalPath(downloadUrl, options.token, saveTo.localPath);
      }
      return downloadUrl;
    };

    const startSpeakerRecording: InstanceClient['startSpeakerRecording'] = async (opts) => {
      if (opts?.recordingId !== undefined) validateRecordingId(opts.recordingId);
      const result = await sendRequest<{ recordingId: string }>('startSpeakerRecording', {
        recordingId: opts?.recordingId,
      });
      validateRecordingId(result.recordingId);
      return result.recordingId;
    };

    const stopSpeakerRecording: InstanceClient['stopSpeakerRecording'] = async (recordingId, saveTo = {}) => {
      if (recordingId !== undefined) validateRecordingId(recordingId);
      const result = await sendRequest<{ recordingId?: string }>('stopSpeakerRecording', { recordingId });
      const stoppedId = result.recordingId ?? recordingId;
      if (stoppedId === undefined) throw new Error('Runtime did not return the stopped recordingId');
      validateRecordingId(stoppedId);
      const downloadUrl = speakerRecordingDownloadUrl(options.apiUrl, stoppedId);
      if (saveTo.localPath) {
        await downloadFileToLocalPath(downloadUrl, options.token, saveTo.localPath);
      }
      return downloadUrl;
    };

    const startAppLogCapture = async (opts: { bundleId: string; persist?: PersistOption }): Promise<void> => {
      if (!opts.bundleId) {
        throw new Error('bundleId must be a non-empty string');
      }
      await sendRequest<void>('startAppLogCapture', {
        bundleId: opts.bundleId,
        ...persistFields(opts.persist),
      });
    };

    // A stop answers once its persisted capture is uploaded, which grows with the capture's length.
    const captureStopTimeoutMs = 300_000;

    const stopAppLogCapture = async (): Promise<void> => {
      await sendRequest<void>('stopAppLogCapture', {}, undefined, captureStopTimeoutMs);
    };

    const startEventCapture = async (opts?: { persist?: PersistOption }): Promise<void> => {
      await sendRequest<void>('startEventCapture', { ...persistFields(opts?.persist) });
    };

    const stopEventCapture = async (): Promise<void> => {
      await sendRequest<void>('stopEventCapture', {}, undefined, captureStopTimeoutMs);
    };

    const startPerformanceCapture = async (opts?: { ttlSeconds?: number }): Promise<void> => {
      await sendRequest<void>('startPerformanceCapture', ttlFields(opts?.ttlSeconds));
    };

    const stopPerformanceCapture = async (): Promise<void> => {
      await sendRequest<void>('stopPerformanceCapture', {}, undefined, captureStopTimeoutMs);
    };

    const tailSession = <T extends { ts: number }>(
      stream: 'applogs' | 'events',
      onEntry: (entry: T) => void,
      onError?: (error: Error) => void,
    ): (() => void) =>
      streamSessionEntries<T>({
        url: `${options.apiUrl}/session/${stream}/events`,
        token: options.token,
        onEntry,
        onError,
      });

    const streamAppLogCapture = (handlers: {
      onLine: (line: SessionLogLine) => void;
      onError?: (error: Error) => void;
    }): (() => void) => tailSession('applogs', handlers.onLine, handlers.onError);

    const streamEventCapture = (handlers: {
      onEvent: (event: SessionEvent) => void;
      onError?: (error: Error) => void;
    }): (() => void) => tailSession('events', handlers.onEvent, handlers.onError);

    const streamClientPerformance = (handlers: PerformanceStreamHandlers): (() => void) =>
      streamPerformance({ ...handlers, apiUrl: options.apiUrl, token: options.token });

    const stopRecording = async (saveTo: { presignedUrl?: string; localPath?: string }): Promise<string> => {
      await sendRequest<void>('stopVideoRecording', {
        upload: saveTo.presignedUrl ? { presignedUrl: saveTo.presignedUrl } : undefined,
      });
      const downloadUrl = buildDownloadUrl(options.apiUrl);
      if (saveTo.localPath) {
        await downloadFileToLocalPath(downloadUrl, options.token, saveTo.localPath);
      }
      return downloadUrl;
    };

    const playOnMicrophone = async (
      audioPath: string,
      microphoneOptions?: { once?: boolean },
    ): Promise<IosPlayOnMicrophoneResult> => {
      if (!audioPath) {
        throw new Error('path must be a non-empty string');
      }
      // JSON.stringify drops undefined values, so an unset `once` is
      // simply omitted from the wire message (host defaults to looping).
      return sendRequest<IosPlayOnMicrophoneResult>('playOnMicrophone', {
        path: audioPath,
        once: microphoneOptions?.once,
      });
    };

    const stopMicrophonePlayback = async (): Promise<void> => {
      await sendRequest<void>('stopMicrophonePlayback');
    };

    const microphoneStatus = async (): Promise<IosMicrophoneStatus> => {
      return sendRequest<IosMicrophoneStatus>('microphoneStatus');
    };

    const keepAlive = (): void => transport.keepAlive();

    const syncApp: InstanceClient['syncApp'] = async (
      localAppBundlePath: string,
      opts?: {
        install?: boolean;
        basisCacheDir?: string;
        launchMode?: FolderSyncOptions['launchMode'];
        watch?: boolean;
        onSyncComplete?: FolderSyncOptions['onSyncComplete'];
      },
    ): Promise<SyncFolderResult> => {
      const preparedApp = await prepareAppBundlePath(localAppBundlePath);
      const appBundlePath = preparedApp.appPath;
      const infoPlistPath = path.join(appBundlePath, 'Info.plist');
      const infoPlistStat = await fs.promises.stat(infoPlistPath).catch(() => null);
      if (!infoPlistStat?.isFile()) {
        throw new Error(`The folder is not a valid app bundle: missing Info.plist at ${infoPlistPath}`);
      }
      if (!cachedDeviceInfo) {
        throw new Error('Device info not available yet; wait for client connection to be established.');
      }
      const resolvedPath = path.resolve(preparedApp.cacheIdentityPath);
      const folderName = path.basename(resolvedPath);
      const hash = crypto.createHash('sha1').update(resolvedPath).digest('hex').slice(0, 8);
      const cacheKey = `limsync-cache-${folderName}-${hash}`;
      const basisCacheDir = opts?.basisCacheDir ?? path.join(os.tmpdir(), cacheKey);
      const shouldWatch = opts?.watch ?? true;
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
            break;
        }
      };
      const folderSyncOpts: FolderSyncOptions = {
        apiUrl: options.apiUrl,
        token: options.token,
        udid: cacheKey,
        ignoreFn: await createIgnoreFn(appBundlePath, { basisCacheDir, log: syncLog }),
        basisCacheDir,
        log: syncLog,
        install: opts?.install ?? true,
        launchMode: opts?.launchMode ?? 'ForegroundIfRunning',
        watch: preparedApp.isArchive ? false : shouldWatch,
        ...(opts?.onSyncComplete ? { onSyncComplete: opts.onSyncComplete } : {}),
      };
      const result = await syncFolder(appBundlePath, folderSyncOpts);
      if (!preparedApp.isArchive || !preparedApp.archivePath || !shouldWatch) {
        return result;
      }
      const archiveWatcher = watchAppArchive({
        archivePath: preparedApp.archivePath,
        log: syncLog,
        onExtracted: async () => {
          // syncFolder fires onSyncComplete itself, so archive re-syncs
          // surface through the same callback.
          await syncFolder(appBundlePath, folderSyncOpts);
        },
      });
      return {
        ...result,
        stopWatching: async () => {
          await archiveWatcher.close();
        },
      };
    };

    const syncTestProducts: InstanceClient['syncTestProducts'] = async (localProductsPath, opts) => {
      const resolvedPath = path.resolve(localProductsPath);
      const stat = await fs.promises.stat(resolvedPath).catch(() => null);
      if (!stat?.isDirectory()) {
        throw new Error(`Test products must be a folder: ${resolvedPath}`);
      }
      const hash = crypto.createHash('sha1').update(resolvedPath).digest('hex').slice(0, 12);
      const root = opts?.rootName ?? `xctest-${hash}`;
      const result = await syncFolder(resolvedPath, {
        apiUrl: options.apiUrl,
        token: options.token,
        udid: `xctest-${hash}`,
        rootName: root,
        // Test bundles and their host apps, not one app: the run installs what the manifest names.
        install: false,
        launchMode: 'None',
        watch: false,
        ignoreFn: () => false,
        basisCacheDir: opts?.basisCacheDir ?? path.join(os.tmpdir(), `limsync-cache-xctest-${hash}`),
        log: (level, msg) => logger[level](msg),
      });
      return { root, bytesSent: result.bytesSent ?? 0 };
    };

    const runXctest: InstanceClient['runXctest'] = (request, opts) =>
      runXctestStream(options.apiUrl, options.token, request, opts?.signal);

    const lsof = (): Promise<LsofEntry[]> => {
      return sendRequest<LsofEntry[]>('listOpenFiles', { kind: 'unix' });
    };

    const xcrun = (args: string[]): Promise<CommandResult> => {
      return sendRequest<CommandResult>('xcrun', { args });
    };

    const startXcrunShim = async (): Promise<string> => {
      const shim = await startClientXcrunShim({
        deviceInfo: cachedDeviceInfo,
        listApps,
        simctl,
        syncApp,
      });
      xcrunShimCleanups.push(shim.close);
      return shim.dir;
    };

    const xcodebuild = (args: string[]): Promise<CommandResult> => {
      return sendRequest<CommandResult>('xcodebuild', { args });
    };

    const fetchDeviceInfo = (): Promise<DeviceInfo> => {
      return sendRequest<DeviceInfo>('deviceInfo');
    };

    const restoreSnapshot = async ({
      onUpdate,
      timeoutMs = SNAPSHOT_RESTORE_TIMEOUT_MS,
      key,
      encryptionKey,
    }: IosSnapshotRestoreOptions): Promise<IosSnapshotRequestStatus> => {
      let reported = '';
      return followDaemonSnapshot<IosSnapshotRequestStatus>({
        apiUrl: options.apiUrl,
        token: options.token,
        request: {
          ...(key !== undefined && { key }),
          ...(encryptionKey !== undefined && { encryptionKey }),
        },
        timeoutMs,
        onStatus: (status) => {
          const seen = `${status.restore.phase}/${status.restore.reason ?? ''}`;
          if (seen !== reported) {
            reported = seen;
            onUpdate?.(status);
          }
          return isIosRequestRestoreTerminal(status.restore.phase);
        },
        unavailableError: () => new IosSnapshotRequestUnavailableError(),
        timeoutError: (last) => new IosSnapshotTimeoutError(timeoutMs, last),
      });
    };

    const getDeviceInfo = async (): Promise<DeviceInfo> => {
      return Object.assign(cachedDeviceInfo, await fetchDeviceInfo());
    };

    // Cached device info, populated during connection
    let cachedDeviceInfo!: DeviceInfo;

    /** Tracks a streamed command, sends its request, and returns the handle. */
    const startExecution = <E extends SimctlExecution>(
      id: string,
      execution: E,
      request: SimctlRequest | LldbRequest,
      disconnectOnExit: boolean | undefined,
      signal?: AbortSignal,
    ): E => {
      simctlExecutions.set(id, execution);

      // If disconnectOnExit is enabled, register listeners before any async operations
      if (disconnectOnExit) {
        execution.once('exit', () => {
          logger.debug(`Execution ${id} finished, disconnecting due to disconnectOnExit`);
          disconnect();
        });
        execution.once('error', () => {
          logger.debug(`Execution ${id} errored, disconnecting due to disconnectOnExit`);
          disconnect();
        });
      }

      if (signal?.aborted) {
        // Defer the error to the next tick so the caller can attach listeners.
        process.nextTick(() => {
          simctlExecutions.delete(id);
          execution._handleError(signal.reason);
        });
        return execution;
      }
      if (signal) {
        // Ends the command on the simulator too, then fails the execution at once
        // instead of waiting for the simulator to report the exit.
        const onAbort = () => {
          transport.send({ type: 'simctlTerminate', id });
          simctlExecutions.delete(id);
          execution._handleError(signal.reason);
        };
        signal.addEventListener('abort', onAbort, { once: true });
        execution._onDisarm(() => signal.removeEventListener('abort', onAbort));
      }

      // Send request asynchronously
      if (!transport.isOpen()) {
        // Defer error to next tick to allow caller to attach listeners
        process.nextTick(() => {
          simctlExecutions.delete(id);
          execution._handleError(new Error('WebSocket is not connected or connection is not open.'));
        });
        return execution;
      }

      // stdin can carry secrets such as one-time codes, so it stays out of the log.
      logger.debug(`Sending ${request.type} request:`, { ...request, stdin: undefined });
      transport.send(request as unknown as Record<string, unknown>, (err?: Error) => {
        if (err) {
          logger.error(`Failed to send ${request.type} request:`, err);
          simctlExecutions.delete(id);
          execution._handleError(err);
        }
      });

      return execution;
    };

    /**
     * Asks the instance to end a streamed command. The command stays tracked: the instance answers
     * with its exit, which is what ends `wait()`.
     */
    const stopExecution = (id: string, execution: SimctlExecution): void => {
      if (!execution.isRunning) return;
      if (!transport.send({ type: 'simctlTerminate', id })) {
        // Without a connection the instance has already ended the command and cannot say so.
        simctlExecutions.delete(id);
        execution._handleExit(143);
      }
    };

    const simctl = (args: string[], opts: SimctlOptions = {}): SimctlExecution => {
      const id = generateId();
      const request: SimctlRequest = {
        type: 'simctl',
        ...(opts.envFromSecret && { envFromSecret: opts.envFromSecret }),
        id,
        args,
        ...(opts.stdin !== undefined && { stdin: Buffer.from(opts.stdin).toString('base64') }),
      };
      const signals = [
        opts.signal,
        opts.timeoutMs === undefined ? undefined : AbortSignal.timeout(opts.timeoutMs),
      ].filter((s) => s !== undefined);
      const execution: SimctlExecution = new SimctlExecution(() => stopExecution(id, execution));
      return startExecution(
        id,
        execution,
        request,
        opts.disconnectOnExit,
        signals.length > 0 ? AbortSignal.any(signals) : undefined,
      );
    };

    const lldb = (args: string[], opts: LldbOptions = {}): LldbExecution => {
      const id = generateId();
      const sendInput = (data: Buffer | undefined, close: boolean, sequence: number) => {
        transport.send({
          type: 'lldbInput',
          id,
          sequence,
          ...(data && { data: data.toString('base64') }),
          ...(close && { close }),
        });
      };
      // A session dropped without `end` would otherwise keep the app stopped.
      const execution: LldbExecution = new LldbExecution(() => stopExecution(id, execution), sendInput);
      const request: LldbRequest = {
        type: 'lldb',
        id,
        args,
        ...(opts.bundleId !== undefined && { bundleId: opts.bundleId }),
        ...(opts.pid !== undefined && { pid: opts.pid }),
        ...(opts.stdin !== undefined && { stdin: Buffer.from(opts.stdin).toString('base64') }),
        ...(opts.keepStdinOpen && { keepStdinOpen: true }),
      };
      return startExecution(id, execution, request, opts.disconnectOnExit);
    };

    const buildFilesUrl = (name: string, opts?: ContainerTargetOptions): string => {
      const params = new URLSearchParams({ name });
      if (opts?.bundleId) {
        params.set('bundleId', opts.bundleId);
        if (opts.containerType) {
          params.set('containerType', opts.containerType);
        }
      }
      return `${options.apiUrl}/files?${params.toString()}`;
    };

    const pushFile = async (
      filePath: string,
      destination: string,
      opts?: ContainerTargetOptions,
    ): Promise<string> => {
      const fileStream = fs.createReadStream(filePath);
      const uploadUrl = buildFilesUrl(destination, opts);
      try {
        // Node's fetch (undici) supports streaming request bodies but TS DOM types may not include
        // `duplex` and may not accept Node ReadStreams as BodyInit in some configs.
        const response = await nodeProxyTransport.fetch(uploadUrl, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/octet-stream',
            'Content-Length': fs.statSync(filePath).size.toString(),
            Authorization: `Bearer ${options.token}`,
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
      } catch (err) {
        logger.debug(`Failed to upload file ${filePath}:`, err);
        throw err;
      }
    };

    const pullFile = async (name: string, opts?: ContainerTargetOptions): Promise<Buffer> => {
      const response = await nodeProxyTransport.fetch(buildFilesUrl(name, opts), {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${options.token}`,
        },
      });
      if (!response.ok) {
        const errorBody = await response.text();
        throw new Error(`Download of '${name}' failed: ${response.status} ${errorBody}`);
      }
      return Buffer.from(await response.arrayBuffer());
    };

    const pull = async (
      name: string,
      localPath?: string,
      opts?: ContainerTargetOptions,
    ): Promise<PullResult> => {
      const target = await pullTarget(name, localPath);
      return pullToLocalPath(`${buildFilesUrl(name, opts)}&${pullQuery()}`, options.token, name, target);
    };

    const listFiles = async (path = '.', opts?: ContainerTargetOptions): Promise<IosFileEntry[]> => {
      const params = new URLSearchParams();
      if (path && path !== '.') {
        params.set('path', path);
      }
      if (opts?.bundleId) {
        params.set('bundleId', opts.bundleId);
        if (opts.containerType) {
          params.set('containerType', opts.containerType);
        }
      }
      const query = params.toString();
      const url = `${options.apiUrl}/files/list${query ? `?${query}` : ''}`;
      const response = await nodeProxyTransport.fetch(url, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${options.token}`,
        },
      });
      if (!response.ok) {
        const errorBody = await response.text();
        throw new Error(`Listing of '${path}' failed: ${response.status} ${errorBody}`);
      }
      const result = (await response.json()) as { entries: IosFileEntry[] };
      return result.entries;
    };

    const deleteFile = async (name: string, opts?: ContainerTargetOptions): Promise<void> => {
      const response = await nodeProxyTransport.fetch(buildFilesUrl(name, opts), {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${options.token}`,
        },
      });
      if (!response.ok) {
        const errorBody = await response.text();
        throw new Error(`Deletion of '${name}' failed: ${response.status} ${errorBody}`);
      }
    };

    const setCameraVideo = async (filePath: string, cameraOptions?: CameraVideoOptions): Promise<void> => {
      // Fixed prefix so repeat calls with the same file overwrite the
      // previous upload instead of accumulating staging files.
      const destination = `limrun-camera-${path.basename(filePath)}`;
      const remotePath = await pushFile(filePath, destination);
      await sendRequest<void>('cameraControl', {
        action: 'setSource',
        source: 'video',
        arg: remotePath,
        loop: cameraOptions?.loop ?? true,
      });
    };

    const clearCameraVideo = (): Promise<void> => {
      return sendRequest<void>('cameraControl', { action: 'reset' });
    };

    const setStoreKitConfig = async (bundleId: string, storekit: Buffer | Uint8Array): Promise<void> => {
      const body = Buffer.isBuffer(storekit) ? storekit : Buffer.from(storekit);
      const url = `${options.apiUrl}/payments/storeKitConfigs/${encodeURIComponent(bundleId)}`;
      // No manual Content-Length: fetch computes it from the Buffer, and setting
      // it too makes Node 22's built-in fetch send a duplicate that the npm undici
      // proxy dispatcher rejects whenever HTTP(S)_PROXY is set.
      const response = await nodeProxyTransport.fetch(url, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/octet-stream',
          Authorization: `Bearer ${options.token}`,
        },
        body: body as any,
      } as any);
      if (!response.ok) {
        const errorBody = await response.text();
        throw new Error(`setStoreKitConfig failed: ${response.status} ${errorBody}`);
      }
    };

    const addCaCertificate = (pem: string): Promise<TrustedCaCertificate> =>
      postTrustedCaCertificate(`${options.apiUrl}/trusted-cas`, options.token, pem);

    const setBlockedDomains = (domains: string[]): Promise<string[]> =>
      requestBlockedDomains(`${options.apiUrl}/blocked-domains`, options.token, domains);

    const getBlockedDomains = (): Promise<string[]> =>
      requestBlockedDomains(`${options.apiUrl}/blocked-domains`, options.token);

    const clearStoreKitConfig = async (bundleId: string): Promise<void> => {
      const url = `${options.apiUrl}/payments/storeKitConfigs/${encodeURIComponent(bundleId)}`;
      const response = await nodeProxyTransport.fetch(url, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${options.token}`,
        },
      });
      if (!response.ok) {
        const errorBody = await response.text();
        throw new Error(`clearStoreKitConfig failed: ${response.status} ${errorBody}`);
      }
    };

    const discoverStoreKitConfig = async (
      bundleId: string,
      discoverOptions?: StoreKitDiscoverOptions,
    ): Promise<StoreKitDiscoverResult> => {
      const timeoutSeconds = discoverOptions?.timeoutSeconds ?? 120;
      const url = `${options.apiUrl}/payments/storeKitConfigs/${encodeURIComponent(bundleId)}/discover`;
      // Give the client 10 extra seconds beyond the server's own deadline
      // so we never abort before the server returns its 408.
      const timeout = AbortSignal.timeout((timeoutSeconds + 10) * 1000);
      const signal = discoverOptions?.signal ? AbortSignal.any([timeout, discoverOptions.signal]) : timeout;
      const response = await nodeProxyTransport.fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${options.token}`,
        },
        body: JSON.stringify({ timeoutSeconds }),
        signal,
      } as any);
      if (!response.ok) {
        const errorBody = await response.text();
        throw new Error(`discoverStoreKitConfig failed: ${response.status} ${errorBody}`);
      }
      const result = (await response.json()) as {
        ok: boolean;
        itemsFound: number;
        productsCount: number;
        subscriptionsCount: number;
        subscriptionGroupsCount: number;
      };
      return {
        itemsFound: result.itemsFound,
        productsCount: result.productsCount,
        subscriptionsCount: result.subscriptionsCount,
        subscriptionGroupsCount: result.subscriptionGroupsCount,
      };
    };

    const softReset = async (bundleId: string, resetOptions?: SoftResetOptions): Promise<SoftResetResult> => {
      const body: { bundleId: string; strategy?: SoftResetStrategy } = { bundleId };
      if (resetOptions?.strategy) {
        body.strategy = resetOptions.strategy;
      }
      const url = `${options.apiUrl}/softReset`;
      const response = await nodeProxyTransport.fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${options.token}`,
        },
        body: JSON.stringify(body),
      } as any);
      if (!response.ok) {
        const errorBody = await response.text();
        throw new Error(`softReset failed: ${response.status} ${errorBody}`);
      }
      const result = (await response.json()) as {
        ok: boolean;
        strategy: SoftResetStrategy;
        bundleId: string;
        itemsCleared?: number;
        durationMs: number;
      };
      const out: SoftResetResult = {
        strategy: result.strategy,
        bundleId: result.bundleId,
        durationMs: result.durationMs,
      };
      if (result.itemsCleared !== undefined) {
        out.itemsCleared = result.itemsCleared;
      }
      return out;
    };

    const startReverseTunnel = async (tunnelOptions: ReverseTunnelOptions): Promise<ReverseTunnel> => {
      assertPort(
        tunnelOptions.remotePort,
        'remotePort',
        REVERSE_TUNNEL_REMOTE_PORT_MIN,
        REVERSE_TUNNEL_REMOTE_PORT_MAX,
      );
      const localPort = tunnelOptions.localPort ?? tunnelOptions.remotePort;
      assertPort(localPort, 'localPort', 1, 65535);

      const remoteURL = deriveReverseTunnelUrl(options.apiUrl, tunnelOptions.remotePort);
      return startReverseTcpTunnel(remoteURL, options.token, {
        localHost: tunnelOptions.localHost ?? '127.0.0.1',
        localPort,
        logLevel: tunnelOptions.logLevel ?? logLevel,
      });
    };

    const startTunnel = async (tunnelOptions: TunnelOptions): Promise<Tunnel> => {
      return startDestinationTcpTunnel(
        deriveDestinationTunnelURL(options.apiUrl),
        options.token,
        destinationTunnelDialOptions(tunnelOptions, logLevel),
      );
    };

    const getTunnelStatus = async (): Promise<TunnelStatus> => {
      return getDestinationTunnelStatus(options.apiUrl, options.token);
    };

    const stopTunnel = async (tunnelId: string): Promise<void> => {
      await stopDestinationTunnel(options.apiUrl, options.token, tunnelId);
    };

    const targetHttpPortUrl = (port: number): string => {
      assertPort(port, 'port', 1, 65535);
      const prefix = deriveTargetHttpPortUrlPrefix(options.apiUrl);
      if (!prefix) {
        throw new Error('Cannot derive the target HTTP port URL: apiUrl does not end in /api');
      }
      return `${prefix}${port}`;
    };

    const startHttpProxy = async (proxyOptions: HttpProxyOptions): Promise<number> => {
      assertPort(proxyOptions.localPort, 'localPort', 1, 65535);

      const proxy = await startLocalHttpProxy({
        localPort: proxyOptions.localPort,
        remoteBaseUrl: proxyOptions.remoteBaseUrl,
        headers: {
          authorization: `Bearer ${options.token}`,
        },
      });
      httpProxyCleanups.push(proxy.close);
      return proxy.port;
    };

    const startForwardHttpProxy = async (proxyOptions: ForwardHttpProxyOptions): Promise<number> => {
      assertPort(proxyOptions.matchPort, 'matchPort', 1, 65535);

      const proxy = await startLocalForwardHttpProxy({
        matchPort: proxyOptions.matchPort,
        remoteBaseUrl: proxyOptions.remoteBaseUrl,
        headers: {
          authorization: `Bearer ${options.token}`,
        },
      });
      httpProxyCleanups.push(proxy.close);
      return proxy.port;
    };

    const disconnect = (): void => transport.disconnect();

    const getConnectionState = (): ConnectionState => transport.getConnectionState();

    const onConnectionStateChange = (callback: ConnectionStateCallback): (() => void) =>
      transport.onConnectionStateChange(callback);

    transport = await openSignalingTransport({
      apiUrl: options.apiUrl,
      token: options.token,
      logger,
      ...(options.maxReconnectAttempts !== undefined && {
        maxReconnectAttempts: options.maxReconnectAttempts,
      }),
      ...(options.reconnectDelay !== undefined && { reconnectDelay: options.reconnectDelay }),
      ...(options.maxReconnectDelay !== undefined && { maxReconnectDelay: options.maxReconnectDelay }),
      responseHandlers: responseHandlers as Record<string, (message: SignalingMessage) => unknown>,
      replyError: (message) => commandError(message as unknown as ServerResponse),
      redactRequest: redactRequestForDebug,
      handleMessage: (signal) => {
        const message = signal as unknown as ServerResponse;
        if (handleAppExit(message) || handleAppHang(message)) {
          return true;
        }

        // Handle simctl streaming separately (it uses multiple messages per request)
        if (message.type === 'simctlStream') {
          const execution = simctlExecutions.get(message.id);
          if (!execution) {
            logger.debug(`Received simctl stream for unknown execution: ${message.id}`);
            return true;
          }
          if (execution instanceof LldbExecution) {
            execution._handleStarted();
          }

          if (message.stdout) {
            try {
              execution._handleStdout(Buffer.from(message.stdout, 'base64'));
            } catch (err) {
              logger.error('Failed to decode stdout data:', err);
            }
          }

          if (message.stderr) {
            try {
              execution._handleStderr(Buffer.from(message.stderr, 'base64'));
            } catch (err) {
              logger.error('Failed to decode stderr data:', err);
            }
          }

          if (message.exitCode !== undefined) {
            logger.debug(`Simctl execution ${message.id} completed with exit code ${message.exitCode}`);
            // Forget the execution first: an exit listener may disconnect, and disconnecting
            // fails every execution still tracked, including this one.
            simctlExecutions.delete(message.id);
            execution._handleExit(message.exitCode);
          }
          return true;
        }
        return false;
      },
      onConnectionLost: failExecutions,
      onClosed: () => {
        cleanupClientResources();
        clearServerNotifications();
      },
      onFirstOpen: async (opened) => {
        transport = opened;
        cachedDeviceInfo = await fetchDeviceInfo();
        logger.debug('Device info fetched:', cachedDeviceInfo);
      },
    });

    return {
      screenshot,
      elementTree,
      elementTreeRaw,
      focusedElement,
      readElementTree,
      tap,
      tapWithScreenSize,
      tapElement,
      incrementElement,
      decrementElement,
      setElementValue,
      axAction,
      axPress: (selector) => axAction(selector, 'press'),
      axIncrement: (selector) => axAction(selector, 'increment'),
      axDecrement: (selector) => axAction(selector, 'decrement'),
      axCancel: (selector) => axAction(selector, 'cancel'),
      axScrollToVisible: (selector) => axAction(selector, 'scrollToVisible'),
      axCustom: (selector, name) => sendAxAction('custom', { selector, name }),
      axScrollPage: (selector, direction) => sendAxAction('scrollPage', { selector, direction }),
      axWaitForElement,
      typeText,
      pressKey,
      toggleKeyboard,
      launchApp,
      terminateApp,
      watchApp,
      monitorApp,
      appLogTail,
      streamAppLog,
      streamSyslog,
      listApps,
      openUrl,
      installApp,
      installAppByName: (assetName, options) => installApp({ assetName }, options),
      saveKeychain,
      restoreKeychain,
      resetKeychain,
      setPermission,
      getPermission,
      restartServices,
      setOrientation,
      getFoldState,
      screenshotDisplay,
      tapDisplay,
      setDuoOrientation,
      setHingeAngle,
      scroll,
      performActions,
      startRecording,
      stopRecording,
      startRecordingSession,
      stopRecordingSession,
      startSpeakerRecording,
      stopSpeakerRecording,
      startAppLogCapture,
      stopAppLogCapture,
      startEventCapture,
      stopEventCapture,
      streamAppLogCapture,
      streamEventCapture,
      startPerformanceCapture,
      stopPerformanceCapture,
      streamPerformance: streamClientPerformance,
      sampleStacks: (opts?: SampleStacksOptions) =>
        sampleStacks({ ...opts, apiUrl: options.apiUrl, token: options.token }),
      memoryReport: (opts?: MemoryReportOptions) =>
        memoryReport({ ...opts, apiUrl: options.apiUrl, token: options.token }),
      playOnMicrophone,
      stopMicrophonePlayback,
      microphoneStatus,
      keepAlive,
      syncApp,
      syncTestProducts,
      runXctest,
      setStoreKitConfig,
      addCaCertificate,
      setBlockedDomains,
      getBlockedDomains,
      clearStoreKitConfig,
      discoverStoreKitConfig,
      softReset,
      startReverseTunnel,
      startTunnel,
      getTunnelStatus,
      stopTunnel,
      targetHttpPortUrl,
      startHttpProxy,
      startForwardHttpProxy,
      disconnect,
      getConnectionState,
      onConnectionStateChange,
      simctl,
      lldb,
      xcrun,
      startXcrunShim,
      xcodebuild,
      pushFile,
      pullFile,
      pull,
      listFiles,
      deleteFile,
      setCameraVideo,
      clearCameraVideo,
      lsof,
      deviceInfo: cachedDeviceInfo,
      getDeviceInfo,
      restoreSnapshot,
    };
  }
}
