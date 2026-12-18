import nodePath from 'path';

import { type ExecChildProcess } from '../exec-client';
import { assetSourceFields, type AssetSource } from '../internal/asset-source';
import { directInstanceHttpError } from '../internal/direct-instance-errors';
import { nodeProxyTransport } from '../internal/proxy-transport';
import { type ConnectionState, type ConnectionStateCallback } from '../internal/signaling-transport';
import { postTrustedCaCertificate } from '../internal/trusted-ca';
import { type PullResult } from '../internal/file-transfer';
import { type TcpTunnelOptions, type Tunnel } from '../tunnel';
import { type BuildRunOptions, type EnvApi, type LogLevel } from './daemon-client-shared';
import {
  connectDesktopClient,
  type DesktopLaunchAppOptions,
  type DesktopLaunchAppResult,
  type DesktopLaunchMode,
  type DesktopPoint,
} from './desktop-client-shared';
import {
  desktopGuestApi,
  type DesktopFileEntry,
  type DesktopSshAccess,
  type DesktopSyncOptions,
  type DesktopSyncResult,
} from './desktop-guest-api';
import {
  desktopAccessibility,
  type DesktopAxFindTextOptions,
  type DesktopAxFrame,
  type DesktopAxListMenuItemsOptions,
  type DesktopAxMenuItem,
  type DesktopAxMenuOptions,
  type DesktopAxMenuSelection,
  type DesktopAxResult,
  type DesktopAxTextRange,
  type DesktopAxWaitOptions,
  type DesktopElementResult,
  type DesktopElementTreeOptions,
  type DesktopElementTreeRead,
  type DesktopFocusedElement,
  type DesktopTapElementActivation,
  type DesktopTapElementOptions,
  type DesktopTapElementResult,
} from './desktop-accessibility';
import { WindowsInstances, type WindowsInstance } from './windows-instances';
import { restoreDesktopSnapshot, type DesktopSnapshotProgress } from './desktop-snapshot';
import {
  desktopRecording,
  type DesktopRecordingDestination,
  type DesktopRecordingOptions,
} from './desktop-recording';
import { LimrunError } from '../core/error';
import { APIPromise } from '../core/api-promise';
import { RequestOptions } from '../internal/request-options';
import { path } from '../internal/utils/path';
import { type SessionArtifact } from './session-artifacts';
import { type ElementTreeFrame } from '../ios-client';

export type { PullResult } from '../internal/file-transfer';

export type WindowsCreateClientParams = { logLevel?: LogLevel } & (
  | { instance: WindowsInstance }
  | { apiUrl: string; token: string }
);

/** A point on the screen, in pixels of {@link WindowsClient.screenshot}, from the top-left corner. */
export type WindowsPoint = DesktopPoint;
/** What launchApp and installApp do with an app that already runs. */
export type WindowsLaunchMode = DesktopLaunchMode;
/**
 * Options of {@link WindowsClient.launchApp}. Arguments and environment reach desktop apps only,
 * and only when the app starts.
 */
export type WindowsLaunchAppOptions = DesktopLaunchAppOptions;
/** The app {@link WindowsClient.launchApp} launched or brought to the front. */
export type WindowsLaunchAppResult = DesktopLaunchAppResult;

/**
 * Modifier keys held while a key is pressed. `meta` is the Windows key, except with C, V, X, A or
 * Z, where it sends Control, as Command does on a Mac.
 */
export type WindowsModifier = 'shift' | 'control' | 'alt' | 'meta';

/** One app of {@link WindowsClient.listApps}. */
export interface WindowsInstalledApp {
  /**
   * The app's ID, which launchApp and terminateApp take: the executable's path for a desktop app,
   * or the AppUserModelID of a packaged one.
   */
  bundleId: string;
  name: string;
  /** `system` for an app that is part of Windows, `user` for any other. */
  installType: 'system' | 'user';
  /** Present while the app runs. */
  pid?: number;
}

export interface WindowsInstallAppOptions {
  /** The download's MD5. The instance checks the download against it. */
  md5?: string;
  /** Opens the app the install added once it is installed. Omit it to leave the app closed. */
  launchMode?: WindowsLaunchMode;
  /**
   * Defaults to 35 minutes, past the instance's own 30-minute bound on downloading and installing
   * the app.
   */
  timeoutMs?: number;
}

export interface WindowsInstallAppResult {
  /**
   * The ID of the app the install added, as listApps reports it; the first by name when it added
   * several. Absent when the installer added no app.
   */
  bundleId?: string;
  /** The supplied URL, when installed from one. */
  url?: string;
  /** The supplied asset name, when installed from one. */
  assetName?: string;
}

/**
 * Options of {@link WindowsClient.startRecording}. A Windows recording has no sound. `persist`
 * uploads it to Limrun's bucket when it stops, or when the instance is deleted while it runs; list
 * it with `windowsInstances.listRecordings`.
 */
export type WindowsRecordingOptions = Pick<DesktopRecordingOptions, 'recordingId' | 'quality' | 'persist'>;

/** Where a stopped recording goes, besides the instance's own download URL. */
export type WindowsRecordingDestination = DesktopRecordingDestination;

/** Options of {@link WindowsClient.exec}. */
export interface WindowsExecOptions {
  /** The shell the command line runs in: `powershell`, the default, or `cmd`. */
  shell?: 'powershell' | 'cmd';
  /**
   * Seconds the command may run before the instance ends it, from 1 to 3540. Defaults to 600. The
   * instance answers only once the command ends, and the client waits an hour at most.
   */
  timeoutSeconds?: number;
}

/**
 * Options of {@link WindowsClient.run}. `cwd` is absolute, such as `C:\work\app`, or relative to
 * the user's profile folder, which it defaults to. Secret references are not supported on Windows.
 */
export type WindowsRunOptions = Omit<BuildRunOptions, 'envFromSecret' | 'fileFromSecret'>;

/** Options of {@link WindowsClient.sync}. */
export type WindowsSyncOptions = DesktopSyncOptions;

/** What {@link WindowsClient.sync} did. */
export type WindowsSyncResult = DesktopSyncResult;

/** One entry of {@link WindowsClient.listFiles}. */
export type WindowsFileEntry = DesktopFileEntry;

/** Where the guest's SSH server can be reached once {@link WindowsClient.enableSsh} returns. */
export type WindowsSshAccess = DesktopSshAccess;

/** What {@link WindowsClient.exec} ran to. */
export interface WindowsExecResult {
  /** The command's exit code: 124 when it ran past `timeoutSeconds`. */
  exitCode: number;
  stdout: string;
  stderr: string;
  /** True when stdout or stderr passed 4 MiB and the rest was dropped. */
  truncated?: boolean;
}

/**
 * Picks elements by their UI Automation properties, as {@link WindowsElementTreeNode} names them.
 * Every key given must match, and exactly one element must match, except for
 * {@link WindowsClient.axWaitForElement}, which takes the first of several.
 */
export interface WindowsSelector {
  /** The AutomationId, exactly. Apps do not always keep it unique. */
  AutomationId?: string;
  /** The Name, exactly. A window's Name is its title. */
  Name?: string;
  /** Part of the Name, ignoring case. */
  NameContains?: string;
  /** The control type, such as `Button` or `Edit`, ignoring case. */
  ControlType?: string;
  /** The ClassName, exactly. */
  ClassName?: string;
  /** The Value pattern's text, or the RangeValue as text such as `'50'`, exactly. */
  Value?: string;
}

/**
 * The actions {@link WindowsClient.axAction} takes.
 * - `press`: invoke a button, menu item or link; toggle a checkbox; select a list item; or expand
 *   or collapse a tree item, whichever the element supports first.
 * - `increment`, `decrement`: step a slider or spinner by its small change.
 * - `raise`: bring the element's app to the front.
 * - `showMenu`: open the element's context menu, with a right click at its center.
 * - `scrollToVisible`: scroll the element's container until the element is on screen.
 */
export type WindowsAxAction = 'press' | 'increment' | 'decrement' | 'raise' | 'showMenu' | 'scrollToVisible';

/** What an element can do, as its node's `actions` lists it. */
export type WindowsElementAction =
  | WindowsAxAction
  | 'setValue'
  | 'select'
  | 'expand'
  | 'collapse'
  | 'setWindowState'
  | 'setFrame'
  | 'findText'
  | 'selectText'
  | 'replaceText';

/**
 * A window state for {@link WindowsClient.axSetWindowState}. Windows has no full screen an app can
 * be asked for, so `fullScreen` maximizes, as `maximized` does.
 */
export type WindowsAxWindowState = 'minimized' | 'maximized' | 'fullScreen' | 'normal';

/**
 * One element of the guest's UI Automation tree, with UI Automation's own property names, as
 * Inspect.exe and Accessibility Insights show them. `actions`, `frame`, `children`,
 * `has_offscreen_children` and `truncated` are Limrun's, as on macOS.
 */
export interface WindowsElementTreeNode {
  /** The control type, such as `Button`, `Edit`, `Document` or `Window`. */
  ControlType: string;
  /** The localized control type, such as `button`; absent when the app gives none. */
  LocalizedControlType?: string;
  /** The Name. A window's Name is its title. */
  Name?: string;
  /** The AutomationId. Apps do not always keep it unique. */
  AutomationId?: string;
  /** The ClassName, such as `Edit` or `Chrome_WidgetWin_1`. */
  ClassName?: string;
  HelpText?: string;
  /** The keyboard shortcut, such as `Ctrl+S`. */
  AcceleratorKey?: string;
  /** The ARIA role web content gives the element. */
  AriaRole?: string;
  /** The Value pattern's text. A password field's value is left out. */
  Value?: string;
  /** The RangeValue pattern's value, such as a slider's position. */
  RangeValue?: number;
  /** The Toggle pattern's state, such as a checkbox's. */
  ToggleState?: 'On' | 'Off' | 'Indeterminate';
  /** The ExpandCollapse pattern's state; absent when the element cannot expand. */
  ExpandCollapseState?: 'Collapsed' | 'Expanded' | 'PartiallyExpanded';
  /** A window's state. */
  WindowVisualState?: 'Normal' | 'Maximized' | 'Minimized';
  /** Present only when true. */
  IsSelected?: boolean;
  IsEnabled: boolean;
  /** Present only when true. */
  HasKeyboardFocus?: boolean;
  /** Present only when true: a password field, whose `Value` is left out. */
  IsPassword?: boolean;
  ProcessId: number;
  actions: WindowsElementAction[];
  /** In pixels of `screenshot()`, from the top-left corner, so its center is a valid `tap` point. */
  frame: ElementTreeFrame;
  children?: WindowsElementTreeNode[];
  /** True when `visibleOnly` left out children of this element that lie outside the display. */
  has_offscreen_children?: boolean;
  /** True when the instance cut this element's children at one of its limits. */
  truncated?: boolean;
}

/**
 * The windows in front: popups and dialogs above the foreground window, the foreground window and
 * its owners, then minimized app windows. A point read holds the one element at the point instead.
 */
export type WindowsElementTree = WindowsElementTreeNode[];
/** Options of {@link WindowsClient.elementTree} and its variants. */
export type WindowsElementTreeOptions = DesktopElementTreeOptions;
/** An element tree together with what the instance reports about the screen around it. */
export type WindowsElementTreeRead = DesktopElementTreeRead<WindowsElementTreeNode>;
/** Where typed text would go. */
export type WindowsFocusedElement = DesktopFocusedElement<WindowsElementTreeNode>;
/**
 * How {@link WindowsClient.tapElement} activates the matched element: `click`, the default, scrolls
 * it into view and clicks its center; `ax` presses it as {@link WindowsClient.axPress} does.
 */
export type WindowsTapElementActivation = DesktopTapElementActivation;
export type WindowsTapElementOptions = DesktopTapElementOptions;
export type WindowsTapElementResult = DesktopTapElementResult;
/** The element an increment, decrement or value change went to. */
export type WindowsElementResult = DesktopElementResult;
/** What an action went to. */
export type WindowsAxResult = DesktopAxResult<WindowsElementTreeNode>;
/** A run of text in an element's text, in UTF-16 code units as JavaScript strings count them. */
export type WindowsAxTextRange = DesktopAxTextRange;
export type WindowsAxFindTextOptions = DesktopAxFindTextOptions<WindowsSelector>;
/** A window's position and size, in pixels of `screenshot()`, from the top-left corner. */
export type WindowsAxFrame = DesktopAxFrame;
/** The app whose menu bar to use, by the ID {@link WindowsClient.launchApp} takes; by default the app in front. */
export type WindowsAxMenuOptions = DesktopAxMenuOptions;
export type WindowsAxListMenuItemsOptions = DesktopAxListMenuItemsOptions;
/** The menu item {@link WindowsClient.axSelectMenuItem} pressed. */
export type WindowsAxMenuSelection = DesktopAxMenuSelection;
/** One item of a menu bar. Separators are left out. */
export type WindowsAxMenuItem = DesktopAxMenuItem;
export type WindowsAxWaitOptions = DesktopAxWaitOptions;

/**
 * WindowsClient works inside a running Windows instance: it runs commands as the logged-on user,
 * moves files and folders in and out, forwards local ports into the guest, drives the screen with
 * the mouse and keyboard or by element through UI Automation, and installs and runs apps.
 *
 * Guest paths are absolute, such as `C:\Users\Public\app`, or relative to the logged-on user's
 * profile folder, as `~\app` or `app`. The guest answers a path that starts with `\` or `/`, or
 * names a drive without a folder such as `D:app`, with an error: such a path depends on a current
 * drive or folder the instance does not share with the user.
 *
 * Commands go over the instance's signaling WebSocket, as on macOS, which the client opens when it
 * is created and keeps open, reconnecting when it drops. Call {@link disconnect} when done.
 */
export interface WindowsClient extends EnvApi {
  /** Close the signaling WebSocket. Pending commands fail; an exec already running keeps going. */
  disconnect(): void;

  /** Send an application-level keepAlive message on the signaling WebSocket. */
  keepAlive(): void;

  /** The signaling WebSocket's connection state. */
  getConnectionState(): ConnectionState;

  /** Register a callback for connection state changes. Returns a function that unregisters it. */
  onConnectionStateChange(callback: ConnectionStateCallback): () => void;

  /**
   * Run a command line as the logged-on user, with that user's administrator rights, in the user's
   * profile folder and with no input. Resolves once it exits, with its exit code and output.
   * PowerShell exits with the last native command's exit code. Unlike {@link run}, it does not get
   * the variables {@link setEnv} keeps.
   */
  exec(command: string, options?: WindowsExecOptions): Promise<WindowsExecResult>;

  /**
   * Run a PowerShell command line as the logged-on user, with that user's administrator rights.
   * Output streams on `stdout` and `stderr` as it comes; the promise resolves with the exit code.
   * `kill()` ends the command and everything it started.
   */
  run(commandLine: string, options?: WindowsRunOptions): ExecChildProcess;

  /**
   * Turn on the guest's OpenSSH server and let `publicKey` (one OpenSSH public key line) log in as
   * the logged-on user. Password logins stay off. Reach the server with
   * `startPortForward(localPort, access.port)`.
   */
  enableSsh(publicKey: string): Promise<WindowsSshAccess>;

  /**
   * Accept TCP connections on `localPort` (on 127.0.0.1 unless `hostname` is given) and carry each
   * one to `remotePort` inside the guest.
   */
  startPortForward(
    localPort: number,
    remotePort: number,
    options?: TcpTunnelOptions & { hostname?: string },
  ): Promise<Tunnel>;

  /**
   * Upload a local folder into the guest and keep it in step: the first sync sends every file,
   * later ones only what changed, as xdelta3 patches where that is smaller. Files the local folder
   * no longer has are removed from the guest folder; files created in the guest folder are left
   * alone, and a file deleted in the guest is sent again. The folder's .gitignore files apply. The
   * destination defaults to the local folder's name in the profile folder, and must be a folder of
   * its own, not the profile folder or a drive's root.
   */
  sync(localFolder: string, options?: WindowsSyncOptions): Promise<WindowsSyncResult>;

  /**
   * Upload a local file to a guest path. Parent folders are created and a file already there is
   * replaced. Resolves with the absolute path.
   */
  pushFile(localPath: string, remotePath: string): Promise<string>;

  /**
   * Download a guest file or folder to `localPath`; a folder is unpacked there, merging with what is
   * already there. When `localPath` is an existing folder, the file or folder lands inside it under
   * the remote's name. Defaults to the remote's name in the current directory.
   */
  pull(remotePath: string, localPath?: string): Promise<PullResult>;

  /** List a guest folder, the profile folder when `path` is omitted. Links are not followed. */
  listFiles(path?: string): Promise<WindowsFileEntry[]>;

  /** Delete a guest file, or a folder with everything in it. */
  deleteFile(path: string): Promise<void>;

  /** A JPEG of the screen. Its pixels are the coordinates the input methods take. */
  screenshot(): Promise<Buffer>;

  /** Click at a point. */
  tap(point: WindowsPoint, options?: { button?: 'left' | 'right' }): Promise<void>;

  /** Type text with key presses on the US layout. Text with any other character is refused whole. */
  typeText(text: string): Promise<void>;

  /**
   * Press one key, such as `enter`, `tab`, `escape`, `up`, `f5`, `forwarddelete` or `a`, while
   * holding the given modifiers.
   */
  pressKey(key: string, modifiers?: WindowsModifier[]): Promise<void>;

  /**
   * Scroll by `dy` (positive scrolls down) and `dx` (positive scrolls right) pixels over the point,
   * or wherever the pointer is when none is given. The guest scrolls in wheel notches.
   */
  scroll(options: { dx?: number; dy?: number; at?: WindowsPoint }): Promise<void>;

  /** Press at `from`, move to `to` over `durationMs`, and release. */
  drag(from: WindowsPoint, to: WindowsPoint, options?: { durationMs?: number }): Promise<void>;

  /**
   * The apps the logged-on user can launch: the Start menu's entries and the installed programs
   * whose uninstall entry names their executable. Running apps carry a pid.
   */
  listApps(): Promise<WindowsInstalledApp[]>;

  /**
   * Launch an app by its ID from listApps, its name, or any executable's path, and bring it to the
   * front where Windows allows it. Arguments and environment reach desktop apps only, and only when
   * the app starts.
   */
  launchApp(app: string, options?: WindowsLaunchAppOptions): Promise<WindowsLaunchAppResult>;

  /**
   * Stop every process of an app: each is asked to close its windows, and those still running five
   * seconds later are killed. Succeeds when the app is not running.
   */
  terminateApp(app: string): Promise<void>;

  /**
   * Install an app from an `.msi` or `.exe` installer, a portable `.exe`, or a zip or tar.gz of the
   * app's folder. The instance runs an installer as the logged-on user with administrator rights: an
   * `.msi`, or an NSIS, Inno Setup, WiX Burn or Squirrel `.exe`, silently; an InstallShield, Advanced
   * Installer or 7-Zip `.exe`, or one named like setup or install, as is, so it should install
   * without a prompt. Any other `.exe` is a portable app. It unpacks an archive, or copies a portable
   * `.exe`, into the user's `%LOCALAPPDATA%\Programs`, replacing an earlier copy, and adds the app to
   * the Start menu. An electron-builder portable `.exe` runs as an installer, so pass its folder or a
   * zip instead. The source is a URL, or `{ assetName }`, which the instance resolves with its
   * role's asset read permission.
   */
  installApp(source: AssetSource, options?: WindowsInstallAppOptions): Promise<WindowsInstallAppResult>;

  /** Install an app by exact asset name using the instance role. */
  installAppByName(assetName: string, options?: WindowsInstallAppOptions): Promise<WindowsInstallAppResult>;

  /**
   * Start recording the screen, without sound, and return the recording's ID. Up to eight
   * recordings may be active or finishing at once.
   */
  startRecording(options?: WindowsRecordingOptions): Promise<string>;

  /**
   * Stop a recording, or the latest active one when `recordingId` is omitted, and return its
   * download URL, which takes the instance token and lasts while the instance runs.
   */
  stopRecording(recordingId?: string, saveTo?: WindowsRecordingDestination): Promise<string>;

  /**
   * Trust a PEM-encoded CA certificate machine-wide in the guest, for example the CA of an
   * intercepting proxy you record traffic with. Resolves with the SHA-256 of its DER encoding.
   */
  addCaCertificate(pem: string): Promise<{ sha256: string }>;

  /**
   * Read the UI Automation tree of the windows in front, or with `point` the element there and its
   * descendants. Elevated windows are in it too. While a UAC prompt or the lock screen has the
   * screen, it fails with the code `unavailable`.
   */
  elementTree(point?: WindowsPoint, options?: WindowsElementTreeOptions): Promise<WindowsElementTree>;

  /** {@link elementTree} as the JSON text the instance sends. */
  elementTreeRaw(point?: WindowsPoint, options?: WindowsElementTreeOptions): Promise<string>;

  /** {@link elementTree}, with whether the screen settled when `waitForIdleTimeoutMs` is set. */
  readElementTree(point?: WindowsPoint, options?: WindowsElementTreeOptions): Promise<WindowsElementTreeRead>;

  /** The element with keyboard focus. The desktop counts as none. */
  focusedElement(): Promise<WindowsFocusedElement>;

  /** Activate the one element the selector matches, by default with a click at its center. */
  tapElement(selector: WindowsSelector, options?: WindowsTapElementOptions): Promise<WindowsTapElementResult>;

  /** Step a slider or spinner up by its small change. */
  incrementElement(selector: WindowsSelector): Promise<WindowsElementResult>;

  /** Step a slider or spinner down by its small change. */
  decrementElement(selector: WindowsSelector): Promise<WindowsElementResult>;

  /** Set an element's value, such as a field's text. Without a selector it goes to the focused element. */
  setElementValue(text: string, selector?: WindowsSelector): Promise<WindowsElementResult>;

  /** Perform one of {@link WindowsAxAction} on the element the selector matches. */
  axAction(selector: WindowsSelector, action: WindowsAxAction): Promise<WindowsAxResult>;
  axPress(selector: WindowsSelector): Promise<WindowsAxResult>;
  axIncrement(selector: WindowsSelector): Promise<WindowsAxResult>;
  axDecrement(selector: WindowsSelector): Promise<WindowsAxResult>;
  axRaise(selector: WindowsSelector): Promise<WindowsAxResult>;
  axShowMenu(selector: WindowsSelector): Promise<WindowsAxResult>;
  axScrollToVisible(selector: WindowsSelector): Promise<WindowsAxResult>;

  /** Give the element keyboard focus. */
  axFocus(selector: WindowsSelector): Promise<WindowsAxResult>;

  /** Select a list item, tab or radio button, or with `selected` false remove it from the selection. */
  axSelect(selector: WindowsSelector, selected?: boolean): Promise<WindowsAxResult>;

  /** Expand a tree item, menu item or combo box. */
  axExpand(selector: WindowsSelector): Promise<WindowsAxResult>;

  /** Collapse a tree item, menu item or combo box. */
  axCollapse(selector: WindowsSelector): Promise<WindowsAxResult>;

  /**
   * Select a range of an element's text, such as before {@link axReplaceText}. Without a selector it
   * acts on the focused element.
   */
  axSelectText(range: WindowsAxTextRange, selector?: WindowsSelector): Promise<WindowsAxResult>;

  /**
   * Replace the element's selected text, or insert at its caret. Without a selector it acts on the
   * focused element. A password field refuses it; use {@link setElementValue}.
   */
  axReplaceText(text: string, selector?: WindowsSelector): Promise<WindowsAxResult>;

  /** Move and resize a window. A maximized window needs {@link axSetWindowState} `normal` first. */
  axSetFrame(selector: WindowsSelector, frame: WindowsAxFrame): Promise<WindowsAxResult>;

  /** Minimize, maximize or restore a window. Minimized windows stay in the element tree. */
  axSetWindowState(selector: WindowsSelector, state: WindowsAxWindowState): Promise<WindowsAxResult>;

  /**
   * Find text in an element's text, by default the focused element's, with where each match is
   * drawn. A password field refuses it.
   */
  axFindText(text: string, options?: WindowsAxFindTextOptions): Promise<WindowsAxTextRange[]>;

  /**
   * Open each menu of `path` on the app's menu bar and press its last item, such as
   * `['Format', 'Word Wrap']`. Titles match exactly first, then ignoring case, `&` access keys and a
   * trailing ellipsis. Apps with a ribbon or a command bar have no menu bar.
   */
  axSelectMenuItem(path: string[], options?: WindowsAxMenuOptions): Promise<WindowsAxMenuSelection>;

  /**
   * List the app's menu bar, or the menu at `path`. Windows builds a submenu only while it is open,
   * so this opens each menu and closes it again, briefly visible on the screen; it needs a token
   * that may drive the instance, not only watch it.
   */
  axListMenuItems(options?: WindowsAxListMenuItemsOptions): Promise<WindowsAxMenuItem[]>;

  /**
   * Wait until an element matches the selector, or with `gone` until none does. Resolves with the
   * first match, or `null` once none is left; fails with the code `timeout` when time runs out.
   */
  axWaitForElement(
    selector: WindowsSelector,
    options?: WindowsAxWaitOptions,
  ): Promise<WindowsElementTreeNode | null>;

  /**
   * Restore a disk snapshot into the guest and set the key the instance saves under when it
   * terminates. A snapshot is an asset of kind `WindowsSnapshot`, so the instance's role needs read
   * on the restore keys' asset names, and create, upload and update on `key`'s. A role that grants
   * no asset permission at all fails the restore and the save.
   *
   * Each restore key is tried in order: its exact name first, then the newest asset whose name
   * starts with it, skipping snapshots saved on another Windows build or image lineage. Without
   * `restoreKeys`, `key` is restored. Without either, the instance restores the keys of the
   * `spec.snapshot` it was created with and saves under that key. An instance created without one
   * then restores nothing and it resolves with a skipped restore, and one from before create took
   * a snapshot resolves with the save's state. An empty `restoreKeys` restores nothing and resolves
   * with the save's state. Call it once the instance is ready and before using the guest; asking
   * again joins the restore already running. The guest signs the user out and back in at the end,
   * which viewers do not see. Resolves with the final progress event; `onProgress` sees every
   * event, with byte counts while downloading. An instance whose image keeps no snapshots, or one
   * that is gone, rejects with `WindowsSnapshotUnavailableError`.
   */
  restoreSnapshot(options: WindowsSnapshotRestoreOptions): Promise<WindowsSnapshotProgress>;
}

export interface WindowsSnapshotRestoreOptions {
  /**
   * The asset name the instance saves its changes under when it terminates. Set once. Defaults to
   * the key of the create's `spec.snapshot`.
   */
  key?: string;
  /**
   * Asset names, or name prefixes, to restore from, in order. Defaults to `key`, then to the
   * restore keys of the create's `spec.snapshot`.
   */
  restoreKeys?: string[];
  /**
   * A base64 AES-256 key, 32 random bytes, that encrypts the save and decrypts the restore. Limrun
   * stores no copy, so a lost key makes the snapshot unreadable. Generate one with
   * `openssl rand -base64 32`.
   */
  encryptionKey?: string;
  /**
   * Guest paths the save under `key` leaves out, each with everything under it, such as build
   * output or secrets. A path is absolute on `C:`, such as `C:\work\build`, or relative to the
   * logged-on user's profile folder, written with or without a leading `~`. A segment may use `*`,
   * `?` and `[...]`, and a `**` segment matches any number of folders, as in `~\**\node_modules`.
   * Case is ignored. Up to 100. They need `key` and are fixed with it.
   */
  excludePaths?: string[];
  /** Called once per distinct state, and again as the download progresses. */
  onProgress?: (progress: WindowsSnapshotProgress) => void;
  /** How long to wait for the restore to end. Defaults to thirty-five minutes. */
  timeoutMs?: number;
}

/** A restore's progress, as the instance reports it. */
export type WindowsSnapshotProgress = DesktopSnapshotProgress;

/**
 * The instance answered the snapshot request with 404: its image keeps no disk snapshots, or the
 * instance is gone. Nothing was restored, and the instance saves nothing.
 */
export class WindowsSnapshotUnavailableError extends LimrunError {
  constructor() {
    super(
      'This Windows instance takes no disk snapshot requests: its image keeps no snapshots, or the instance is gone.',
    );
    this.name = 'WindowsSnapshotUnavailableError';
  }
}

declare module './windows-instances' {
  interface WindowsInstances {
    /** Create a client that works inside a running Windows instance. */
    createClient(params: WindowsCreateClientParams): Promise<WindowsClient>;
    /** List the instance's persisted screen recordings, also after it ends, until each expires. */
    listRecordings(id: string, options?: RequestOptions): APIPromise<SessionArtifact[]>;
  }
}

// The method body lives in a subclass and is grafted onto the generated class,
// as for the other instance types, so generated files need no patch.
class WindowsInstancesHelpers extends WindowsInstances {
  override async createClient(params: WindowsCreateClientParams): Promise<WindowsClient> {
    const { apiUrl, token, log, send, commands } = await connectDesktopClient(params, '[WindowsInstance]');
    // limulator's appInstallation, which the instance takes for an installer or an app archive.
    const installApp = (
      source: AssetSource,
      options?: WindowsInstallAppOptions,
    ): Promise<WindowsInstallAppResult> =>
      send(
        'appInstallation',
        {
          ...assetSourceFields(source),
          ...(options?.md5 !== undefined && { md5: options.md5 }),
          ...(options?.launchMode !== undefined && { launchMode: options.launchMode }),
        },
        (msg): WindowsInstallAppResult => ({
          ...(msg['bundleId'] && { bundleId: msg['bundleId'] }),
          ...(msg['url'] !== undefined && { url: msg['url'] }),
          ...(msg['assetName'] !== undefined && { assetName: msg['assetName'] }),
        }),
        options?.timeoutMs ?? installAppTimeoutMs,
      );
    return {
      ...commands,
      ...desktopGuestApi({ apiUrl, token, log, send, guestPath: nodePath.win32 }),
      ...desktopRecording({ apiUrl, token, send }),
      ...desktopAccessibility<WindowsElementTreeNode, WindowsSelector, WindowsAxAction, WindowsAxWindowState>(
        send,
      ).methods,

      async exec(command, options) {
        if (!command.trim()) throw new Error('command must not be empty');
        const timeoutSeconds = options?.timeoutSeconds;
        if (
          timeoutSeconds !== undefined &&
          (!Number.isInteger(timeoutSeconds) || timeoutSeconds < 1 || timeoutSeconds > maxExecTimeoutSeconds)
        ) {
          throw new Error(`timeoutSeconds must be an integer between 1 and ${maxExecTimeoutSeconds}`);
        }
        // The instance answers once the command ends, so the request waits as long as it runs.
        const response = await nodeProxyTransport.fetchLongRequest(`${apiUrl}/agent/exec`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({
            command,
            ...(options?.shell !== undefined && { shell: options.shell }),
            ...(timeoutSeconds !== undefined && { timeoutSeconds }),
          }),
        });
        if (!response.ok) {
          const text = (await response.text()).trim();
          throw directInstanceHttpError('POST /agent/exec', response.status, text, response.headers);
        }
        return (await response.json()) as WindowsExecResult;
      },

      installApp,

      installAppByName(assetName, options) {
        return installApp({ assetName }, options);
      },

      addCaCertificate(pem) {
        return postTrustedCaCertificate<{ sha256: string }>(`${apiUrl}/trusted-cas`, token, pem);
      },

      restoreSnapshot(options) {
        return restoreDesktopSnapshot(apiUrl, token, options, {
          // Past the instance's own thirty-minute bound on a restore.
          defaultTimeoutMs: 35 * 60 * 1000,
          unavailableError: () => new WindowsSnapshotUnavailableError(),
        });
      },
    };
  }
}

// The instance may answer some seconds after an exec's timeout. A minute short of the client's
// one-hour wait leaves room for that and for the network.
const maxExecTimeoutSeconds = 3540;

// Waits past the instance's own thirty-minute bound, so its error arrives before the client gives up.
const installAppTimeoutMs = 35 * 60_000;

WindowsInstances.prototype.createClient = WindowsInstancesHelpers.prototype.createClient;

WindowsInstances.prototype.listRecordings = function (this: WindowsInstances, id, options) {
  return this._client.get(path`/v1/windows_instances/${id}/session_artifacts`, {
    ...options,
    query: { ...options?.query, kind: 'recording' },
  });
};
