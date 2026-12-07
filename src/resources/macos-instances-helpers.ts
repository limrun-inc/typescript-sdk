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
  CommandError,
  TAP_ELEMENT_TIMEOUT_MS,
  type AccessibilityPoint,
  type AccessibilitySelector,
  type ElementTreeFrame,
} from '../ios-client';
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
import { LimrunError } from '../core/error';
import { followDaemonSnapshot } from '../internal/daemon-snapshot';
import { nodeProxyTransport } from '../internal/proxy-transport';
import {
  EGRESS_HEADERS_LABEL,
  egressHeadersLabelValue,
  putEgressHeaders,
  putEgressHeadersWithRetry,
} from '../internal/egress-headers';
import type { Limrun } from '../client';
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

/** The prompt {@link MacosClient.acceptAuthDialog} answered. */
export interface MacosAuthDialogResult {
  /** The process that showed the prompt: `SecurityAgent`, `coreautha`, or the app whose sheet asked. */
  app: string;
  /** The prompt's text, such as "Allow administrator access for a script started by bash?". */
  message: string;
}

/** A privacy permission {@link MacosClient.setPermissions} grants or revokes, as System Settings names it. */
export type MacosPermission =
  | 'accessibility'
  | 'screenRecording'
  | 'inputMonitoring'
  | 'postEvents'
  | 'fullDiskAccess'
  | 'developerTools'
  | 'remoteDesktop';

/** One change for {@link MacosClient.setPermissions}. */
export interface MacosPermissionChange {
  permission: MacosPermission;
  /** The app: its bundle ID, its name, the path of its `.app` bundle, or an executable's absolute path. */
  app: string;
  /** False revokes the permission, leaving it denied. Default: true. */
  allowed?: boolean;
}

/** One change {@link MacosClient.setPermissions} applied, in the order of the request. */
export interface MacosPermissionResult {
  permission: MacosPermission;
  /** The app as the request named it. */
  app: string;
  /** The bundle ID or executable path macOS records the permission for. */
  client: string;
  allowed: boolean;
}

/**
 * One element of the macOS accessibility tree. Keys match the iOS element tree's where the two
 * platforms share a concept; macOS has `actions` instead of iOS's traits and custom actions.
 */
export interface MacosElementTreeNode {
  /** The role without its AX prefix, such as `Button`; what a selector's `type` matches. */
  type: string;
  /** The Accessibility role, such as `AXButton`. */
  role: string;
  subrole?: string | null;
  role_description: string;
  /** The description, else the title, else a static text's value, else a field's placeholder. */
  AXLabel?: string;
  title?: string;
  /** Absent when the element has no value. */
  AXValue?: string | number | boolean;
  /** The element's accessibilityIdentifier. */
  AXUniqueId?: string;
  help?: string;
  enabled: boolean;
  /** Present only when true. */
  focused?: boolean;
  /** Present only when true. */
  selected?: boolean;
  pid: number;
  /**
   * What the element can do. Apple's standard actions use the names of {@link MacosAxStandardAction},
   * such as `press` or `showMenu`, which {@link MacosClient.axAction} takes; an app's custom actions
   * keep the app's name, such as `Archive`, which {@link MacosClient.axCustom} takes; any other
   * Accessibility action keeps its raw name.
   */
  actions: Array<MacosAxStandardAction | (string & {})>;
  /** A menu item's keyboard shortcut, such as `⌘⇧E`. */
  shortcut?: string;
  /** The URL of a link, web area or document. */
  url?: string;
  /** Present only when true: the document has unsaved changes. */
  edited?: boolean;
  /** Present only when true: a form field that must be filled in. */
  required?: boolean;
  /** Why the element's value is invalid, such as `true` or `spelling`; absent when it is valid. */
  invalid?: string;
  /** A web page element's DOM id, in Safari and other WebKit views. */
  domId?: string;
  /** Present only when true: a window in the Dock. */
  minimized?: boolean;
  /** Present only when true: a window in full screen. */
  fullScreen?: boolean;
  /** Whether a disclosure triangle, outline row or combo box is expanded; absent when it cannot expand. */
  expanded?: boolean;
  /** In pixels of `screenshot()`, from the top-left corner, so its center is a valid `tap` point. */
  frame: ElementTreeFrame;
  AXFrame: string;
  children?: MacosElementTreeNode[];
  /** True when `visibleOnly` left out children of this element that lie outside the display. */
  has_offscreen_children?: boolean;
  /** True when the instance cut this element's children at its 4000-element limit. */
  truncated?: boolean;
}

/**
 * The frontmost app's application element, after any system prompt in front of it, such as a
 * password prompt. A point read holds the one element at the point instead.
 */
export type MacosElementTree = MacosElementTreeNode[];

/** Options of {@link MacosClient.elementTree} and its variants. */
export interface MacosElementTreeOptions {
  /** Skip branches whose nonempty frames fall outside the display. Full-tree reads only. Defaults to false. */
  visibleOnly?: boolean;
  /**
   * Wait up to this many milliseconds, at most 30000, for the screen to settle before answering:
   * until two reads in a row match and the screen stops animating. {@link MacosElementTreeRead.idle}
   * says whether it settled in time.
   */
  waitForIdleTimeoutMs?: number;
}

/** An element tree together with what the instance reports about the screen around it. */
export interface MacosElementTreeRead {
  tree: MacosElementTree;
  /** Whether the screen settled in time. Present only when `waitForIdleTimeoutMs` was set. */
  idle?: boolean;
}

/** Where typed text would go. */
export interface MacosFocusedElement {
  /** The element with keyboard focus, without its children, or `null` when none has it. */
  element: MacosElementTreeNode | null;
}

/**
 * How {@link MacosClient.tapElement} activates the matched element. `click` (the default) scrolls
 * the element into view when it can and clicks its center with the mouse; `ax` performs an
 * Accessibility press without moving the mouse.
 */
export type MacosTapElementActivation = 'click' | 'ax';

export interface MacosTapElementOptions {
  activate?: MacosTapElementActivation;
  /** Timeout in milliseconds, default 90 seconds, as on iOS: scrolling into view can take long. */
  timeoutMs?: number;
}

export interface MacosTapElementResult {
  elementLabel?: string;
  elementType?: string;
  /** The activation that ran. */
  method?: MacosTapElementActivation;
}

/** The element an increment, decrement or value change went to. */
export interface MacosElementResult {
  elementLabel?: string;
}

/**
 * Apple's standard Accessibility actions, by the names an element tree node's `actions` lists.
 * - `press`: click a button, menu item, checkbox or link.
 * - `increment`, `decrement`: step a slider, stepper or other adjustable element.
 * - `confirm`: accept, as Return does in a field or dialog.
 * - `cancel`: dismiss, as Escape does.
 * - `raise`: bring a window to the front.
 * - `showMenu`: open the element's context or pop-up menu.
 * - `pick`: choose a menu item or pop-up option.
 * - `scrollToVisible`: scroll the element's container until the element is on screen.
 * - `showAlternateUI`, `showDefaultUI`: show the controls an app reveals on hover, and hide them again.
 */
export type MacosAxStandardAction =
  | 'press'
  | 'increment'
  | 'decrement'
  | 'confirm'
  | 'cancel'
  | 'raise'
  | 'showMenu'
  | 'pick'
  | 'scrollToVisible'
  | 'showAlternateUI'
  | 'showDefaultUI';

/** What an Accessibility action or attribute change went to. */
export interface MacosAxResult {
  /** The element acted on, without its children, as the instance read it afterwards. */
  element?: MacosElementTreeNode;
}

/** A run of text in an element's value, in UTF-16 code units as JavaScript strings count them. */
export interface MacosAxTextRange {
  location: number;
  length: number;
  /**
   * Where the text is drawn, in pixels of `screenshot()`, when the app reports it. Set by
   * {@link MacosClient.axFindText}; {@link MacosClient.axSelectText} ignores it.
   */
  frame?: ElementTreeFrame;
}

export interface MacosAxFindTextOptions {
  /** The element whose text to search. Defaults to the focused element. */
  selector?: AccessibilitySelector;
  /** Match regardless of case. Defaults to false. */
  ignoreCase?: boolean;
}

/** A window's position and size, in pixels of `screenshot()`, from the top-left corner. */
export interface MacosAxFrame {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** `minimized` sends the window to the Dock; `normal` restores it from the Dock or full screen. */
export type MacosAxWindowState = 'minimized' | 'fullScreen' | 'normal';

export interface MacosAxMenuOptions {
  /** The running app whose menu bar to use. Defaults to the frontmost app. */
  bundleId?: string;
}

export interface MacosAxListMenuItemsOptions extends MacosAxMenuOptions {
  /** Titles of the menu to list, such as `['File']`. Defaults to the whole menu bar. */
  path?: string[];
}

/** The menu item {@link MacosClient.axSelectMenuItem} pressed. */
export interface MacosAxMenuSelection {
  /** The titles as they matched, such as `['File', 'Export as PDF…']`. */
  path: string[];
  /** The item's keyboard shortcut, such as `⌘⇧E`, when it has one. */
  shortcut?: string;
}

/** One item of a menu bar. Separators are left out. */
export interface MacosAxMenuItem {
  title: string;
  enabled: boolean;
  /** Present only when true: a toggle item showing a checkmark, such as View > Show Path Bar when shown. */
  checked?: boolean;
  /** The item's keyboard shortcut, such as `⌘⇧E`, when it has one. */
  shortcut?: string;
  /** The items of the item's submenu; empty when it has none. */
  children: MacosAxMenuItem[];
}

export interface MacosAxWaitOptions {
  /** Wait until no element matches, instead of until one does. Defaults to false. */
  gone?: boolean;
  /** How long the instance waits, in milliseconds, from 0 to 60000. Defaults to 10000. */
  timeoutMs?: number;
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

  // The element methods mirror the iOS client's. A failure rejects with an `Ios.CommandError`
  // whose `code` is `element_not_found`, `ambiguous_selector`, `no_focused_element`,
  // `no_usable_frame`, `invalid_request`, `unavailable`, `action_failed` (the element cannot do
  // that, or does not list the action) or `timeout` (axWaitForElement). A selector must match
  // exactly one element.

  /**
   * Get the element tree (accessibility hierarchy) of the frontmost app, after any system prompt in
   * front of it.
   * @param point Optional point, in screenshot pixels, to get the element at that location with its children
   * @returns A promise that resolves to the parsed accessibility tree
   */
  elementTree(point?: AccessibilityPoint, options?: MacosElementTreeOptions): Promise<MacosElementTree>;

  /**
   * Get the raw element tree string returned by the instance.
   * @param point Optional point to get the element at that specific location
   * @returns A promise that resolves to the raw accessibility tree payload
   */
  elementTreeRaw(point?: AccessibilityPoint, options?: MacosElementTreeOptions): Promise<string>;

  /**
   * Get the element tree with whether the screen settled.
   * @param point Optional point to get the element at that specific location
   */
  readElementTree(
    point?: AccessibilityPoint,
    options?: MacosElementTreeOptions,
  ): Promise<MacosElementTreeRead>;

  /** Get the element with keyboard focus, where typed text would go. */
  focusedElement(): Promise<MacosFocusedElement>;

  /**
   * Click an accessibility element by selector
   * @param selector The selector criteria to find the element; exactly one element must match
   * @param options Optional activation control; the default scrolls the element into view and
   *   clicks its center, `{ activate: 'ax' }` performs an Accessibility press instead
   * @returns Information about the clicked element, including which method ran
   */
  tapElement(
    selector: AccessibilitySelector,
    options?: MacosTapElementOptions,
  ): Promise<MacosTapElementResult>;

  /**
   * Increment an accessibility element (useful for sliders, steppers, etc.)
   * @param selector The selector criteria to find the element
   * @returns Information about the incremented element
   */
  incrementElement(selector: AccessibilitySelector): Promise<MacosElementResult>;

  /**
   * Decrement an accessibility element (useful for sliders, steppers, etc.)
   * @param selector The selector criteria to find the element
   * @returns Information about the decremented element
   */
  decrementElement(selector: AccessibilitySelector): Promise<MacosElementResult>;

  /**
   * Set an element's value directly, without key events. Much faster than
   * typing, but the app sees no key presses; use typeText for real typing.
   * @param text The text value to set
   * @param selector The selector to find the element. Omit it to target the
   *   focused element; the instance resolves focus.
   * @returns Information about the modified element
   */
  setElementValue(text: string, selector?: AccessibilitySelector): Promise<MacosElementResult>;

  /**
   * Perform one of Apple's standard Accessibility actions on an element, without moving the mouse.
   * The element's `actions` in the element tree lists the ones it supports; one it does not list
   * fails with `action_failed`. `axPress` and its siblings each perform one of these.
   * @param selector The selector to find the element
   * @param action Such as `press`, `showMenu` or `raise`
   * @returns The element acted on
   */
  axAction(selector: AccessibilitySelector, action: MacosAxStandardAction): Promise<MacosAxResult>;

  /** Press a button, menu item, checkbox or link without moving the mouse. */
  axPress(selector: AccessibilitySelector): Promise<MacosAxResult>;

  /** Step a slider, stepper or other adjustable element up. Same as `incrementElement`, reporting the element. */
  axIncrement(selector: AccessibilitySelector): Promise<MacosAxResult>;

  /** Step a slider, stepper or other adjustable element down. Same as `decrementElement`, reporting the element. */
  axDecrement(selector: AccessibilitySelector): Promise<MacosAxResult>;

  /** Confirm an element, as Return does in a field or dialog. */
  axConfirm(selector: AccessibilitySelector): Promise<MacosAxResult>;

  /** Cancel an element, as Escape does. */
  axCancel(selector: AccessibilitySelector): Promise<MacosAxResult>;

  /** Bring a window to the front. */
  axRaise(selector: AccessibilitySelector): Promise<MacosAxResult>;

  /** Open an element's context or pop-up menu. */
  axShowMenu(selector: AccessibilitySelector): Promise<MacosAxResult>;

  /** Pick a menu item or pop-up option. */
  axPick(selector: AccessibilitySelector): Promise<MacosAxResult>;

  /** Scroll an element's container until the element is on screen. */
  axScrollToVisible(selector: AccessibilitySelector): Promise<MacosAxResult>;

  /** Show the controls an app reveals when the pointer hovers over an element. */
  axShowAlternateUI(selector: AccessibilitySelector): Promise<MacosAxResult>;

  /** Hide the controls `axShowAlternateUI` revealed. */
  axShowDefaultUI(selector: AccessibilitySelector): Promise<MacosAxResult>;

  /**
   * Perform an app-defined Accessibility action on an element, such as a mail row's `Archive`.
   * @param selector The selector to find the element
   * @param name The action's name as the element's `actions` lists it
   * @returns The element acted on
   */
  axCustom(selector: AccessibilitySelector, name: string): Promise<MacosAxResult>;

  /** Give an element keyboard focus, so typed text goes to it. */
  axFocus(selector: AccessibilitySelector): Promise<MacosAxResult>;

  /**
   * Select an element, such as a table or outline row or a tab.
   * @param selected False deselects it. Defaults to true.
   */
  axSelect(selector: AccessibilitySelector, selected?: boolean): Promise<MacosAxResult>;

  /** Expand a disclosure triangle, an outline row or a combo box. */
  axExpand(selector: AccessibilitySelector): Promise<MacosAxResult>;

  /** Collapse a disclosure triangle, an outline row or a combo box. */
  axCollapse(selector: AccessibilitySelector): Promise<MacosAxResult>;

  /**
   * Select a range of an element's text, such as before {@link MacosClient.axReplaceText}.
   * @param range The range, in UTF-16 code units; a zero length places the insertion point
   * @param selector The text element. Omit it to target the focused element.
   */
  axSelectText(range: MacosAxTextRange, selector?: AccessibilitySelector): Promise<MacosAxResult>;

  /**
   * Replace an element's selected text, or insert at its insertion point, without key events.
   * @param text The replacement
   * @param selector The text element. Omit it to target the focused element.
   */
  axReplaceText(text: string, selector?: AccessibilitySelector): Promise<MacosAxResult>;

  /** Move and resize a window, in pixels of `screenshot()`. */
  axSetFrame(selector: AccessibilitySelector, frame: MacosAxFrame): Promise<MacosAxResult>;

  /** Minimize a window, make it full screen, or restore it to `normal`. */
  axSetWindowState(selector: AccessibilitySelector, state: MacosAxWindowState): Promise<MacosAxResult>;

  /**
   * Find every occurrence, up to 100, of `text` in an element's text value.
   * @returns The ranges, with where each is drawn when the app reports it; empty when none matched
   */
  axFindText(text: string, options?: MacosAxFindTextOptions): Promise<MacosAxTextRange[]>;

  /**
   * Press a menu bar item of the frontmost app, or of the running app `bundleId` names, without
   * opening its menus. Titles match exactly, then regardless of case with `...` equal to `…`. A
   * missing title fails with `element_not_found` and lists the titles at that level; a disabled
   * item fails with `action_failed`.
   * @param path The titles from the menu bar down, such as `['File', 'Export as PDF…']`
   */
  axSelectMenuItem(path: string[], options?: MacosAxMenuOptions): Promise<MacosAxMenuSelection>;

  /** List the menu bar of the frontmost app, or of `bundleId`, or the menu at `path` in it. */
  axListMenuItems(options?: MacosAxListMenuItemsOptions): Promise<MacosAxMenuItem[]>;

  /**
   * Wait until an element matches the selector, or with `gone` until none does. The instance
   * checks every 250 ms and fails with code `timeout` when `timeoutMs` passes first. Unlike the
   * other element methods, more than one element may match.
   * @returns The first element that matched, without its children, or null with `gone`
   */
  axWaitForElement(
    selector: AccessibilitySelector,
    options?: MacosAxWaitOptions,
  ): Promise<MacosElementTreeNode | null>;

  /**
   * Restore a disk snapshot into the guest and set the key the instance saves under when it
   * terminates. A snapshot is an asset of kind `MacOSSnapshot`, so the instance's role needs read
   * on the restore keys' asset names, and create, upload and update on `key`'s.
   *
   * Each restore key is tried in order: its exact name first, then the newest asset whose name
   * starts with it, skipping snapshots saved on another macOS build. Without `restoreKeys`,
   * `key` is restored. Without either, nothing is restored and it resolves with the save's state.
   * Call it once the instance is ready and before using the guest; asking again joins the restore
   * already running. Resolves with the final progress event; `onProgress` sees every event, with
   * byte counts while downloading.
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
   * Answer the password prompt in front of the guest: macOS asking for an administrator's or the
   * keychain's password, in its own window or as a sheet such as System Settings shows. The
   * instance types the guest user's name and password, `limrun`, presses Return, and resolves once
   * the prompt closes. Drive the guest up to the prompt first. It rejects when no prompt is on the
   * screen, or when the prompt stays open because it refused the password.
   */
  acceptAuthDialog(): Promise<MacosAuthDialogResult>;

  /**
   * Grant or revoke privacy permissions in the guest, as System Settings would, all in one pass.
   * Pass 1 to 64 changes; it resolves with what each change applied, in the same order. Camera,
   * microphone and other permissions macOS keeps per user are not covered: answer their prompts
   * on the screen instead.
   */
  setPermissions(permissions: MacosPermissionChange[]): Promise<MacosPermissionResult[]>;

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
  /**
   * A base64 AES-256 key, 32 random bytes, that encrypts the save and decrypts the restore. Limrun
   * stores no copy, so a lost key makes the snapshot unreadable. Generate one with
   * `openssl rand -base64 32`. An instance from before encrypted snapshots rejects it with
   * `MacosSnapshotEncryptionUnsupportedError` and restores nothing.
   */
  encryptionKey?: string;
  /**
   * Guest paths the save under `key` leaves out, each with everything under it, such as build
   * output or secrets. A path is absolute or relative to the guest user's home, and may use `*`,
   * `?` and `[...]` within a segment, a backslash escaping each, and `**` for any number of
   * segments, as in `~/**\/node_modules`. Up to 100. They need `key` and are fixed with it.
   */
  excludePaths?: string[];
  /** Called once per distinct state, and again as the download progresses. */
  onProgress?: (progress: MacosSnapshotProgress) => void;
  /** How long to wait for the restore to end. Defaults to twenty minutes. */
  timeoutMs?: number;
}

/** A restore's progress, as the instance reports it. */
export interface MacosSnapshotProgress {
  /**
   * The restore's phase. A request with neither `key` nor `restoreKeys` restores nothing and
   * reports the save the instance runs when it terminates instead: the phase is then the save's,
   * such as `idle`.
   */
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
      // Failures carry a stable code beside their message, as iOS's do.
      replyError: (message) =>
        new CommandError(message.error!, (message['code'] as string | undefined) || undefined),
      handleMessage: (message: SignalingMessage) => {
        if (message.type !== 'restoreSnapshotProgress') return false;
        if (message['progress']) restoreProgress.get(message.id)?.(message['progress']);
        return true;
      },
    });
    // limacvm's restoreSnapshot over signaling, which every limacvm takes. Progress arrives as
    // restoreSnapshotProgress before the result.
    const restoreOverSignaling = async (
      request: Record<string, unknown>,
      onProgress: MacosSnapshotRestoreOptions['onProgress'],
    ): Promise<MacosSnapshotProgress> => {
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
            request,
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
    };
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

    const readTree = <T>(
      point: AccessibilityPoint | undefined,
      options: MacosElementTreeOptions = {},
      transform: (message: SignalingMessage) => T,
    ): Promise<T> =>
      send(
        'elementTree',
        {
          ...(point && { point: { x: point.x, y: point.y } }),
          ...(options.visibleOnly !== undefined && { visibleOnly: options.visibleOnly }),
          ...(options.waitForIdleTimeoutMs !== undefined && {
            waitForIdleTimeoutMs: options.waitForIdleTimeoutMs,
          }),
        },
        transform,
        // An idle wait runs on the instance before it answers, so the request waits for it too.
        elementTreeTimeoutMs + (options.waitForIdleTimeoutMs ?? 0),
      );
    const parseTree = (msg: SignalingMessage): MacosElementTree =>
      JSON.parse((msg['json'] as string | undefined) || '[]');

    // Every ax* method goes over the one axPerform message.
    const sendAxPerform = <T>(
      action: string,
      params: Record<string, unknown>,
      transform: (message: SignalingMessage) => T,
      timeoutMs = axPerformTimeoutMs,
    ): Promise<T> => send('axPerform', { action, ...params }, transform, timeoutMs);
    const sendAxAction = (action: string, params: Record<string, unknown>) =>
      sendAxPerform(
        action,
        params,
        (msg): MacosAxResult => (msg['element'] ? { element: msg['element'] } : {}),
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

      acceptAuthDialog() {
        return send(
          'acceptAuthDialog',
          {},
          (msg): MacosAuthDialogResult => ({
            app: (msg['app'] as string | undefined) ?? '',
            message: (msg['message'] as string | undefined) ?? '',
          }),
          acceptAuthDialogTimeoutMs,
        );
      },

      setPermissions(permissions) {
        return send(
          'setPermissions',
          { permissions },
          (msg): MacosPermissionResult[] =>
            ((msg['permissions'] as MacosPermissionResult[] | undefined) ?? []).map((p) => ({
              permission: p.permission,
              app: p.app,
              client: p.client,
              allowed: p.allowed,
            })),
          setPermissionsTimeoutMs,
        );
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
        encryptionKey,
        excludePaths,
        timeoutMs = MACOS_RESTORE_TIMEOUT_MS,
      }: MacosSnapshotRestoreOptions): Promise<MacosSnapshotProgress> {
        const request = {
          ...(key !== undefined && { key }),
          ...(restoreKeys !== undefined && { restoreKeys }),
          ...(encryptionKey !== undefined && { encryptionKey }),
          ...(excludePaths !== undefined && { excludePaths }),
        };
        // A request for no restore reports the save, as signaling does.
        const restores = (restoreKeys ?? (key !== undefined ? [key] : [])).length > 0;
        let last: MacosSnapshotProgress | undefined;
        let reported = '';
        try {
          await followDaemonSnapshot<MacosSnapshotReport>({
            apiUrl,
            token,
            request,
            timeoutMs,
            onStatus: (report) => {
              last = macosSnapshotProgress(report, restores);
              const seen = `${last.phase}/${last.reason ?? ''}/${last.doneBytes ?? ''}`;
              if (seen !== reported) {
                reported = seen;
                onProgress?.(last);
              }
              return !restores || MACOS_RESTORE_TERMINAL.has(report.restore.phase);
            },
            unavailableError: () => new MacosSnapshotRequestUnavailableError(),
            timeoutError: () =>
              new Error(
                `Timed out after ${Math.round(
                  timeoutMs / 1000,
                )}s waiting for the disk snapshot restore to finish` +
                  (last ? ` (last phase: ${last.phase})` : ''),
              ),
          });
          return last!;
        } catch (error) {
          // An instance from before POST /snapshot takes the request over signaling only.
          if (!(error instanceof MacosSnapshotRequestUnavailableError)) throw error;
        }
        // Every instance that encrypts snapshots takes POST /snapshot. An older one would ignore
        // the key and save the guest unencrypted, so it gets no request at all.
        if (encryptionKey !== undefined) throw new MacosSnapshotEncryptionUnsupportedError();
        return restoreOverSignaling(request, onProgress);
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

      elementTree(point, options) {
        return readTree(point, options, parseTree);
      },

      elementTreeRaw(point, options) {
        return readTree(point, options, (msg) => (msg['json'] as string | undefined) ?? '');
      },

      readElementTree(point, options) {
        return readTree(point, options, (msg): MacosElementTreeRead => {
          const read: MacosElementTreeRead = { tree: parseTree(msg) };
          if (msg['idle'] !== undefined) read.idle = msg['idle'];
          return read;
        });
      },

      focusedElement() {
        return send(
          'focusedElement',
          {},
          (msg): MacosFocusedElement => ({
            element: msg['json'] ? (JSON.parse(msg['json']) as MacosElementTreeNode) : null,
          }),
        );
      },

      tapElement(selector, options) {
        return send(
          'tapElement',
          { selector, ...(options?.activate && { activate: options.activate }) },
          (msg): MacosTapElementResult => ({
            ...(msg['elementLabel'] !== undefined && { elementLabel: msg['elementLabel'] }),
            ...(msg['elementType'] !== undefined && { elementType: msg['elementType'] }),
            ...(msg['method'] !== undefined && { method: msg['method'] }),
          }),
          options?.timeoutMs ?? TAP_ELEMENT_TIMEOUT_MS,
        );
      },

      incrementElement(selector) {
        return send('incrementElement', { selector }, elementResult);
      },

      decrementElement(selector) {
        return send('decrementElement', { selector }, elementResult);
      },

      setElementValue(text, selector) {
        // Without a selector the instance targets the focused element.
        return send('setElementValue', { text, ...(selector && { selector }) }, elementResult);
      },

      axAction(selector, action) {
        return sendAxAction(action, { selector });
      },
      axPress: (selector) => sendAxAction('press', { selector }),
      axIncrement: (selector) => sendAxAction('increment', { selector }),
      axDecrement: (selector) => sendAxAction('decrement', { selector }),
      axConfirm: (selector) => sendAxAction('confirm', { selector }),
      axCancel: (selector) => sendAxAction('cancel', { selector }),
      axRaise: (selector) => sendAxAction('raise', { selector }),
      axShowMenu: (selector) => sendAxAction('showMenu', { selector }),
      axPick: (selector) => sendAxAction('pick', { selector }),
      axScrollToVisible: (selector) => sendAxAction('scrollToVisible', { selector }),
      axShowAlternateUI: (selector) => sendAxAction('showAlternateUI', { selector }),
      axShowDefaultUI: (selector) => sendAxAction('showDefaultUI', { selector }),

      axCustom(selector, name) {
        return sendAxAction('custom', { selector, name });
      },

      axFocus(selector) {
        return sendAxAction('focus', { selector });
      },

      axSelect(selector, selected) {
        return sendAxAction('select', { selector, ...(selected !== undefined && { selected }) });
      },

      axExpand(selector) {
        return sendAxAction('expand', { selector });
      },

      axCollapse(selector) {
        return sendAxAction('collapse', { selector });
      },

      axSelectText(range, selector) {
        // Without a selector the instance targets the focused element.
        return sendAxAction('selectText', {
          ...(selector && { selector }),
          location: range.location,
          length: range.length,
        });
      },

      axReplaceText(text, selector) {
        return sendAxAction('replaceText', { ...(selector && { selector }), text });
      },

      axSetFrame(selector, frame) {
        const { x, y, width, height } = frame;
        return sendAxAction('setFrame', { selector, frame: { x, y, width, height } });
      },

      axSetWindowState(selector, state) {
        return sendAxAction('setWindowState', { selector, state });
      },

      axFindText(text, options) {
        return sendAxPerform(
          'findText',
          {
            ...(options?.selector && { selector: options.selector }),
            text,
            ...(options?.ignoreCase !== undefined && { ignoreCase: options.ignoreCase }),
          },
          (msg) => (msg['ranges'] as MacosAxTextRange[] | undefined) ?? [],
        );
      },

      axSelectMenuItem(path, options) {
        return sendAxPerform(
          'selectMenuItem',
          { path, ...(options?.bundleId && { bundleId: options.bundleId }) },
          (msg): MacosAxMenuSelection => ({
            path: (msg['path'] as string[] | undefined) ?? path,
            ...(msg['shortcut'] && { shortcut: msg['shortcut'] }),
          }),
        );
      },

      axListMenuItems(options) {
        return sendAxPerform(
          'listMenuItems',
          {
            ...(options?.path && { path: options.path }),
            ...(options?.bundleId && { bundleId: options.bundleId }),
          },
          (msg) => (msg['menu'] as MacosAxMenuItem[] | undefined) ?? [],
        );
      },

      axWaitForElement(selector, options) {
        const timeoutMs = options?.timeoutMs ?? axWaitTimeoutMs;
        return sendAxPerform(
          'waitForElement',
          { selector, ...(options?.gone && { gone: true }), timeoutMs },
          (msg) => (msg['element'] as MacosElementTreeNode | null | undefined) ?? null,
          // The instance waits before it answers, so the request waits for it too.
          axPerformTimeoutMs + timeoutMs,
        );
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
// The instance waits up to 10 seconds for the prompt to close, after it has typed into it.
const acceptAuthDialogTimeoutMs = 60_000;
const setPermissionsTimeoutMs = 60_000;
const elementTreeTimeoutMs = 30_000;
const axPerformTimeoutMs = 30_000;
const axWaitTimeoutMs = 10_000;

const elementResult = (msg: SignalingMessage): MacosElementResult =>
  msg['elementLabel'] !== undefined ? { elementLabel: msg['elementLabel'] } : {};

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
  const fetchImpl = clientFetch(client, options);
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
 * The fetch the client resolved for its own requests, with the caller's fetchOptions, so the
 * requests create sends to the instance itself go through the same transport as create did:
 * the caller's fetch, or the proxy-aware default.
 */
function clientFetch(client: Limrun, options?: RequestOptions): Fetch {
  const fetch = (client as unknown as { fetch: Fetch }).fetch;
  return (url, init) =>
    // An undefined this, as the client calls it: some fetch implementations reject another one.
    fetch.call(undefined, url, {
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

/** Waits past the instance's own fifteen-minute bound on a restore before giving up on it. */
const MACOS_RESTORE_TIMEOUT_MS = 20 * 60 * 1000;

const MACOS_RESTORE_TERMINAL = new Set(['disabled', 'restored', 'skipped', 'failed']);

/** POST /snapshot answered 404, so the instance predates it or keeps no snapshots. */
class MacosSnapshotRequestUnavailableError extends Error {}

/**
 * `restoreSnapshot` was given an `encryptionKey` and the instance predates encrypted snapshots.
 * Nothing was restored, and the instance saves nothing. A new instance takes the key.
 */
export class MacosSnapshotEncryptionUnsupportedError extends LimrunError {
  constructor() {
    super(
      'This instance predates encrypted disk snapshots, so it cannot take an encryption key; create a new instance.',
    );
    this.name = 'MacosSnapshotEncryptionUnsupportedError';
  }
}

/** The status limacvm answers POST and GET /snapshot with. */
type MacosSnapshotReport = {
  restore: {
    phase: string;
    key?: string;
    matchKind?: string;
    source?: string;
    bytes?: number;
    doneBytes?: number;
    reason?: string;
    message?: string;
  };
  save: { phase: string; key?: string; reason?: string; message?: string };
};

/** The report in the shape signaling's progress events have, which `restoreSnapshot` returns. */
function macosSnapshotProgress(
  { restore, save }: MacosSnapshotReport,
  restores: boolean,
): MacosSnapshotProgress {
  if (!restores) {
    return {
      phase: save.phase,
      ...(save.key && { key: save.key }),
      ...(save.reason && { reason: save.reason }),
      ...(save.message && { message: save.message }),
    };
  }
  return {
    phase: restore.phase,
    ...(restore.key && { key: restore.key }),
    ...(restore.matchKind && { matchKind: restore.matchKind }),
    ...(restore.source && { source: restore.source }),
    ...(restore.bytes && { totalBytes: restore.bytes, doneBytes: restore.doneBytes ?? 0 }),
    // A download that has not learned its total yet still reports its progress.
    ...(!restore.bytes && restore.doneBytes && { doneBytes: restore.doneBytes }),
    ...(restore.reason && { reason: restore.reason }),
    ...(restore.message && { message: restore.message }),
  };
}
