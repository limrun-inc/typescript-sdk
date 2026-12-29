import { DeviceDetachUnavailableError } from '../device-detach';
import { SimulatorDebugSymbolsUnavailableError } from '../simulator-debug-symbols';
import { pullBuildFile } from '../internal/build-pull-file';
import { pullResultBundle } from '../internal/result-bundle';
import { normalizeAssetUpload, type BuildUpload } from '../lib/asset-permissions';
import {
  XcodeInstances as GeneratedXcodeInstances,
  type XcodeInstance,
  type XcodeInstanceCreateParams,
} from './xcode-instances';
import { type IosInstance, type IosInstanceCreateParams } from './ios-instances';
import { type MacosInstance } from './macos-instances';
import { APIPromise } from '../core/api-promise';
import { RequestOptions } from '../internal/request-options';
import { path } from '../internal/utils/path';
import { instanceToken } from '../instance-token';
import {
  followXcodeCache,
  isRestoreTerminal,
  XcodeCacheTimeoutError,
  type XcodeCacheConfig,
  type XcodeCacheFollowOptions,
  type XcodeCacheFollowResult,
  type XcodeInstanceCache,
} from '../xcode-cache';
import {
  cacheFromDaemon,
  followXcodeSnapshot,
  snapshotFromCache,
  XcodeSnapshotRequestUnavailableError,
  XcodeSnapshotTimeoutError,
  type XcodeDaemonSnapshotReport,
  type XcodeSnapshotConfig,
  type XcodeSnapshotFollowOptions,
  type XcodeSnapshotFollowResult,
  type XcodeSnapshotRestoreOptions,
  type XcodeInstanceSnapshot,
} from '../xcode-snapshot';
import { followDaemonSnapshot } from '../internal/daemon-snapshot';
import {
  exec,
  isTestingAction,
  observeExecLogs,
  type AppStoreUploadConfig,
  type AppStoreConnectTeamKey,
  type ExecChildProcess,
  type ExecLogOptions,
  type ExecLogResult,
  type ExecRequest,
  type WebhookConfig,
  type XctestEvent,
} from '../exec-client';

export type {
  AppStoreConnectInlineKey,
  AppStoreConnectKey,
  AppStoreConnectKeySecret,
  AppStoreConnectTeamKey,
  AppStoreUploadConfig,
  ExecLogOptions,
  ExecLogResult,
  WebhookConfig,
} from '../exec-client';
import {
  syncFolder as syncFolderImpl,
  type AdditionalFileSyncEntry,
  type FolderSyncOptions,
} from '../folder-sync';
import { createIgnoreFn } from '../folder-sync-ignore';
import { projectFolderName } from '../project-identity';
import {
  createBuildRun,
  createEnvApi,
  type EnvApi,
  type BuildRunOptions,
  createDaemonLogger,
  instanceEndedProbe,
  instanceLookupOptions,
  deriveBasisCache,
  type BuildLog,
  type LogLevel,
  type SyncResult,
} from './daemon-client-shared';
import { nodeProxyTransport } from '../internal/proxy-transport';
import { directInstanceHttpError, isDirectInstanceHttpError } from '../internal/direct-instance-errors';
import { LimrunError } from '../core/error';
import { validateBuildSettings } from '../build-settings';
import { startTcpTunnel, type Tunnel } from '../tunnel';
import { isTransientError, retryTransient } from '../rbe-session';
import { sseFetch } from '../internal/sse-fetch';
import { createEventSource } from 'eventsource-client';
import { bearer, type TokenSource } from '../token-source';

export type { Tunnel } from '../tunnel';

// LogLevel and SyncResult are platform-neutral and now live in the shared
// daemon-client module; re-exported here so existing deep importers of this
// file keep working.
export type { LogLevel, SyncResult } from './daemon-client-shared';

/** A restore waits past the instance's own fifteen-minute bound before giving up on it. */
const XCODE_RESTORE_TIMEOUT_MS = 20 * 60 * 1000;

export type SyncOptions = {
  /**
   * If true, watch the folder and re-sync on any changes. Defaults to true.
   */
  watch?: boolean;
  /**
   * Directory for the client-side folder-sync cache.
   * Defaults to a temporary directory under the OS temp directory.
   */
  basisCacheDir?: string;
  /** If true, install the app after syncing. Defaults to true. */
  install?: boolean;
  /**
   * Optional predicate for ignoring files and directories during sync.
   * Called with the relative path from the sync root (using forward slashes).
   * For directories, the path ends with '/'.
   * Return true to ignore, false to keep.
   */
  ignore?: (relativePath: string) => boolean;
  /**
   * Optional predicate for force-including paths that would otherwise be
   * dropped (gitignored generated sources, default Xcode excludes). Same
   * calling convention as `ignore`; return true to force-sync the path.
   */
  include?: (relativePath: string) => boolean;
  /**
   * Extra files to sync on every sync pass.
   */
  additionalFiles?: AdditionalFileSyncEntry[];
  /** Called after every successful sync, including watch-triggered re-syncs. */
  onSyncComplete?: FolderSyncOptions['onSyncComplete'];
  /**
   * Folder the project syncs into on the instance. Defaults to a name taken from the Git
   * repository, so every clone and worktree of a project shares one folder and its build state.
   * A project outside Git uses the local folder's name.
   */
  rootName?: string;
};

export type XcodeRunOptions = BuildRunOptions;
export type XcodeProjectConfig = {
  workspace?: string;
  project?: string;
  scheme?: string;
  /**
   * The platform to build for. 'macosx' builds a Mac app signed to run locally, which installs
   * on the attached macOS instance. Omit to let the instance choose: iphonesimulator, or
   * macosx when a macOS instance is attached and no simulator is.
   */
  sdk?: 'iphonesimulator' | 'iphoneos' | 'watchsimulator' | 'watchos' | 'appletvos' | 'xros' | 'macosx';
  /**
   * xcodebuild configuration. Omit to use limbuild's project-type default:
   * Debug for native Xcode builds and Release for React Native / Expo builds.
   */
  configuration?: 'Debug' | 'Release';
  /**
   * Full filename of the built app bundle, including the .app extension
   * (e.g. "MyApp-dev.app"). When set, limbuild takes the artifact from
   * this name in the built products directory verbatim, skipping artifact
   * discovery. Use when the scheme name differs from the product name and
   * discovery picks the wrong bundle.
   */
  artifactName?: string;
  /** Recompile from a clean build folder for this invocation. */
  clean?: boolean;
  /**
   * xcodebuild action. 'build' (default) produces one .app; with a simulator
   * attached it is installed there. 'build-for-testing' compiles the scheme's
   * test targets and, with a simulator attached, runs them there: per-case
   * results stream through XcodeBuildOptions.onXctestEvent and accumulate on
   * ExecResult.xctest, and the exec exits non-zero when tests fail. Requires
   * the iphonesimulator sdk. 'test-without-building' reruns the products the
   * sandbox last built for testing, without syncing or building; it takes only
   * the selection, resultBundle and coverage fields. Older limbuild servers
   * reject the field.
   */
  action?: 'build' | 'build-for-testing' | 'test-without-building';
  /**
   * Run only these tests, in xcodebuild's -only-testing format:
   * Target[/Class[/method]]. A bare target runs that target unfiltered;
   * targets named by no entry are skipped. Mutually exclusive with
   * skipTesting; only valid with a testing action.
   */
  onlyTesting?: string[];
  /**
   * Skip these tests, in xcodebuild's -skip-testing format. A bare target
   * skips that whole target.
   */
  skipTesting?: string[];
  /**
   * When false, 'build-for-testing' compiles the test targets but does not
   * run them even when a simulator is attached. Servers without support
   * ignore the field and still run the tests.
   */
  runTests?: boolean;
  /**
   * Keep the test run's result bundle, reported as
   * ExecResult.xctest.resultBundle; fetch it with XcodeClient.pullResultBundle.
   * Needs a testing action and a test run.
   */
  resultBundle?: boolean;
  /**
   * Build with code coverage and collect it into the result bundle, so a run
   * also needs resultBundle. With runTests false the instrumented products
   * wait for a later 'test-without-building' run.
   */
  coverage?: boolean;
};

export type XcodeGenConfig = {
  /**
   * Relative path from the synced workspace root to the XcodeGen project
   * spec file, like `xcodegen generate --spec`. Omit to use project.yml at
   * the workspace root.
   */
  spec?: string;
  /**
   * Relative path from the synced workspace root to the directory the Xcode
   * project is generated into, like `xcodegen generate --project`. Omit to
   * generate into the spec file's directory.
   */
  project?: string;
  /**
   * Relative path from the synced workspace root to the project root
   * directory that relative paths in the spec resolve against, like
   * `xcodegen generate --project-root`. Omit to use the spec file's
   * directory.
   */
  projectRoot?: string;
};

export type XcodeSigningConfig = {
  certificateP12Base64?: string;
  certificatePassword?: string;
  /**
   * Base64-encoded .mobileprovision profiles, one per bundle the app embeds:
   * the app itself plus each app extension (e.g. WidgetKit) and watch app.
   * All profiles must share the signing certificate, and with more than one
   * profile each must carry an explicit (non-wildcard) bundle id; profiles
   * are matched to bundles by the application-identifier inside them.
   */
  provisioningProfilesBase64?: string[];
  /**
   * Secret ID or name/<exact name> holding the signing certificate, read by
   * the build itself instead of certificateP12Base64 and certificatePassword.
   * The value is the JSON saved for an appleCertificate. The instance role
   * needs `secret:<target>:read`. Requires a server with credential secret
   * support.
   */
  certificateSecret?: string;
  /**
   * Secrets holding provisioning profiles saved for appleProvisioningProfile.
   * The build adds them to provisioningProfilesBase64. The instance role
   * needs `secret:<target>:read` for each.
   */
  provisioningProfileSecrets?: string[];
};

export type XcodeCloudSigningMethod = 'app-store-connect' | 'release-testing' | 'debugging';

/**
 * Apple-managed signing credentials used while exporting an unsigned device
 * archive. Apple retains the signing certificate; callers provide only the
 * App Store Connect team key.
 */
export type XcodeCloudSigningConfig = {
  method: XcodeCloudSigningMethod;
  teamId: string;
  /**
   * Base64-encoded entitlements plists keyed by bundle id, embedded into
   * the archive so cloud signing preserves capability entitlements
   * (HealthKit, CloudKit, app groups, ...). The empty key targets the
   * top-level app. Values must be fully expanded (no $(...) build
   * settings) and every capability must be enabled on the App ID. Older
   * limbuild servers silently ignore this field.
   */
  entitlements?: Record<string, string>;
} & AppStoreConnectTeamKey;

export type ReactNativeBuildConfig = {
  /**
   * Relative path from the synced workspace root to the Expo app directory.
   * Omit to let limbuild auto-detect the app.
   */
  expoAppDir?: string;
  /**
   * Launch URL for Debug React Native / Expo builds.
   *
   * If the build is installed on an attached iOS simulator, the app opens this
   * URL unchanged after build. Otherwise, this option has no launch effect.
   *
   * For Expo dev-client builds, pass the exact dev-client URL or development
   * server URL you want opened.
   */
  devServerURL?: string;
  /**
   * Run `expo prebuild` even when the synced workspace already contains the
   * native ios/ tree, regenerating it in place. Use when the tree holds
   * client-synced files the server treats as user-owned (for example
   * committed Podfile customizations) while the Xcode project itself is
   * generated and gitignored. Requires a detectable Expo project. Older
   * limbuild servers silently ignore this option.
   */
  expoForcePrebuild?: boolean;
  /**
   * Pass `--no-clean` to Expo prebuild to preserve the existing native directory.
   * Omit or set false to use the installed Expo CLI's default. Does not force
   * prebuild to run when it would otherwise be skipped.
   */
  expoNoClean?: boolean;
};

export type XcodeBuildOptions = {
  upload?: BuildUpload;
  signing?: XcodeSigningConfig;
  cloudSigning?: XcodeCloudSigningConfig;
  /**
   * Upload the signed device IPA to App Store Connect after the build.
   * Requires manual or cloud signing; the upload itself supports only
   * sdk=iphoneos builds. Check ExecResult.appstore on
   * completion; it is absent when the instance's limbuild predates the
   * feature (old servers silently ignore this option).
   */
  appstore?: AppStoreUploadConfig;
  reactNative?: ReactNativeBuildConfig;
  /**
   * Explicit XcodeGen inputs for server-side project generation. By default
   * limbuild only generates from a project.yml it discovers, and only when
   * the client did not sync the .xcodeproj itself. Setting either field
   * forces generation with these paths, mirroring `xcodegen generate
   * --spec/--project` run at the synced workspace root.
   */
  xcodegen?: XcodeGenConfig;
  buildSettings?: Record<string, string>;
  /**
   * Ordered KEY=VALUE entries added to the environment of every build
   * pipeline command (dependency installs, expo prebuild, pod install,
   * xcodebuild and its script phases). Server-managed variables (PATH,
   * HOME, ...) cannot be overridden; when a key repeats, the last entry
   * wins. Dependency installs always include devDependencies, so
   * NODE_ENV=production cannot break them. Older limbuild servers
   * silently ignore this option.
   */
  env?: string[];
  /** Secret references resolved by the workload; overrides saved bindings for this operation. */
  envFromSecret?: Record<string, string>;
  fileFromSecret?: Record<string, string>;
  /**
   * Run `git init` in the synced workspace before project generation,
   * dependency resolution, and xcodebuild.
   */
  gitInit?: boolean;
  /**
   * Build a Debug app whose Swift code later builds can replace while it runs:
   * an iOS simulator app on the attached simulator or, with the macosx sdk, a
   * Mac app on the attached macOS instance. When a later build with this
   * option changed only Swift code, the running app shows the edit as the
   * build ends and keeps its state; any other build is installed and launched
   * as usual. Lines starting with "Hot reload:" in the build output say which
   * happened.
   *
   * Needs the simulator or macOS instance to be attached; without it the
   * build is a normal Debug build. Only the iphonesimulator and macosx sdks
   * and the Debug configuration are supported, and the configuration defaults
   * to Debug. React Native and Expo projects are built normally: Fast Refresh
   * already shows their JavaScript edits. Code that already ran, such as app
   * startup, and closures created before a reload keep their old behavior
   * until the app restarts. Older limbuild servers silently ignore this
   * option; one that reloads simulator apps only refuses it for the macosx
   * sdk.
   */
  hotReload?: boolean;
  /** How xcodebuild stdout is processed before streaming. Defaults to 'xcbeautify'. */
  logProcessor?: 'xcbeautify' | 'none';
  /**
   * HTTP callback fired once the build reaches a terminal state (SUCCEEDED,
   * FAILED, or CANCELLED). The payload carries the result (execId, status,
   * exitCode, timing), the instance's identity with a Limrun Console debug
   * link, and a presigned URL for the persisted build log. Delivery is
   * best-effort with bounded retries; a webhook failure never fails the
   * build. Older limbuild servers silently ignore this option.
   */
  webhook?: WebhookConfig;
  /**
   * Called for each XCTest event streamed by a build-for-testing run: one per
   * finished test case, then the terminal summary. The same data accumulates
   * on ExecResult.xctest.
   */
  onXctestEvent?: (event: XctestEvent) => void;
};

export type SimulatorInstallState =
  | 'notInstalled'
  | 'installedOnAttachedSimulator'
  | 'installedOnOtherSimulator';

export type SimulatorDeviceInfo = {
  arch: string;
  model: string;
  name: string;
  osVersion: string;
  platform: string;
  screenHeight: number;
  screenWidth: number;
  udid: string;
};

export type SimulatorAttachment = {
  apiUrl: string;
  iosInstanceId?: string;
  target?: SimulatorDeviceInfo;
};

export type SimulatorBuildStatus = {
  buildId: string;
  sdk: string;
  bundleId?: string;
  installState: SimulatorInstallState;
  syncDurationMs?: number;
  installDurationMs?: number;
};

export type SimulatorStatus = {
  attached: boolean;
  simulator?: SimulatorAttachment;
  latestBuild?: SimulatorBuildStatus;
};

export type SimulatorDebugSymbols = {
  buildId: string;
  bundleId?: string;
  /**
   * Symbol files on the simulator, one per binary of the app that carries debug info. Empty
   * when the build has none the Xcode instance can read, such as a remote Bazel build.
   */
  paths: string[];
};

export type SimulatorAttachResult = {
  attached: boolean;
  alreadyAttached: boolean;
  installedLastBuild: boolean;
  simulator?: SimulatorAttachment;
  latestBuild?: SimulatorBuildStatus;
  installError?: string;
};

export type MacOSAttachment = {
  apiUrl: string;
  macosInstanceId?: string;
};

export type MacOSStatus = {
  attached: boolean;
  macos?: MacOSAttachment;
};

/**
 * Status of the instance's embedded Bazel Remote Build Execution stack, as
 * reported by limbuild's /rbe endpoints.
 */
export type RbeStatus = {
  state: 'stopped' | 'starting' | 'running' | 'failed';
  /** Loopback port of the RBE gRPC frontend inside the instance, when running. */
  frontendPort?: number;
  /**
   * The Xcode version key remote actions must declare via
   * XCODE_VERSION_OVERRIDE (e.g. 26.4.0.17E192), when running. Clients
   * generate their xcode_version_config from it.
   */
  xcodeVersion?: string;
  error?: string;
};

/** Default local TCP port the RBE tunnel listens on. */
export const DEFAULT_RBE_TUNNEL_PORT = 8980;

/** One Xcode installed on the sandbox's node, as reported by limbuild's /xcode. */
export type XcodeInfo = {
  /**
   * Major version, e.g. "27". A node may carry several Xcodes of one major (its GA and a
   * beta). Empty on nodes that predate the Xcode inventory.
   */
  major: string;
  /** Short version, e.g. "27.0" or "27.1". */
  version: string;
  /**
   * "beta" for Apple's developer seeds and for GM seeds Apple has not released yet, "ga" for
   * released builds. A bare major binds only to "ga". Gate App Store publishes on "ga":
   * betaSeed alone is not a beta signal, GM seeds ship without it. Absent on daemons that
   * predate channels.
   */
  channel?: 'ga' | 'beta';
  /** Build, e.g. "27A5252f". */
  build: string;
  /**
   * The version key builds and caches are stamped with (major.minor.patch.build,
   * e.g. 27.0.0.27A5252f). Empty until resolved on a cold node.
   */
  versionKey: string;
  developerDir: string;
  /** Apple's seed number when this Xcode is a beta ("6" for beta 6). Absent for a release. */
  betaSeed?: string;
  /** Whether this is the Xcode the sandbox binds to when nothing was selected. */
  nodeDefault: boolean;
};

/** The sandbox's Xcode binding and the Xcodes it can switch to. */
export type XcodeStatus = {
  bound: XcodeInfo;
  installed: XcodeInfo[];
};

/** Result of binding the sandbox to an Xcode. */
export type XcodeSelectResult = {
  bound: XcodeInfo;
  alreadyBound: boolean;
  /** Whether synced projects lost their DerivedData because the Xcode changed. */
  derivedDataReset: boolean;
};

/** limbuild's GET /info: the sandbox home and, on daemons that support selection, its Xcode. */
export type SandboxInfo = {
  homeDir: string;
  xcode?: XcodeInfo;
};

export type RbeStartOptions = {
  /** Max size of the content-addressable store (CAS), in bytes. */
  casMaxBytes?: number;
  /** Max size of the action cache (AC), in bytes. */
  acMaxBytes?: number;
  /** Number of concurrent build actions the embedded worker runs. */
  workerConcurrency?: number;
};

export type RbeTunnelOptions = {
  /** Local port to listen on. Defaults to DEFAULT_RBE_TUNNEL_PORT (8980). */
  port?: number;
  /** Local address to listen on. Defaults to 127.0.0.1. */
  host?: string;
  logLevel?: LogLevel;
};

export type RbeInstallResult = {
  /** True when the app was synced and installed on the attached simulator. */
  installed: boolean;
  /** CFBundleIdentifier of the installed app, as reported by the simulator. */
  bundleId?: string;
  /** The .app bundle name discovered inside the .ipa (Payload/<appName>.app). */
  appName?: string;
  /** Differential-sync duration in milliseconds. */
  syncDurationMs?: number;
  /** Simulator install duration in milliseconds. */
  installDurationMs?: number;
};

export type RbeUploadOptions = BuildUpload;

export type RbeUploadResult = {
  /** The .app bundle name of the uploaded build; it is the root directory of the uploaded tar.gz. */
  appName: string;
  /** CFBundleIdentifier of the uploaded app, when known. */
  bundleId?: string;
  /** @deprecated Target uploads do not return a download URL. Request one separately with read permission. */
  signedDownloadUrl?: string;
};

/** An in-flight Bazel invocation on the instance's RBE stack. */
export type RbeActiveBuild = {
  invocationId: string;
  /** RUNNING while in flight; terminal statuses appear only on the build-end event. */
  status: 'RUNNING' | (string & {});
  /** The bazel target pattern(s) of the invocation; null when the build has
   *  not reported one yet (the wire always carries the key). */
  pattern?: string[] | null;
};

/** The terminal summary of a Bazel invocation, from the build stream's end event. */
export type RbeBuildEnd = {
  invocationId: string;
  status: 'SUCCEEDED' | 'FAILED' | 'CANCELLED' | 'INCOMPLETE' | (string & {});
  error?: string;
};

/** A Bazel invocation from the instance's bounded recent view: in flight or
 *  recently finished with its terminal status. */
export type RbeBuildSummary = {
  invocationId: string;
  status: 'RUNNING' | 'SUCCEEDED' | 'FAILED' | 'CANCELLED' | 'INCOMPLETE' | (string & {});
  /** The bazel target pattern(s) of the invocation; null when the build never
   *  reported one (e.g. its event stream dropped early). */
  pattern?: string[] | null;
  error?: string | null;
};

export type XcodeClient = EnvApi & {
  /** Stream a regular file to disk. Paths may be absolute or relative to the synced project root. */
  pullFile(remotePath: string, localPath: string): Promise<void>;
  /**
   * Download a run's result bundle, ExecResult.xctest.resultBundle.path, and
   * unpack it as an `.xcresult` directory at localPath, which must not exist.
   */
  pullResultBundle(remotePath: string, localPath: string): Promise<void>;
  /** Sync source code to the xcode instance. In watch mode, keeps syncing on changes. */
  sync: (localCodePath: string, opts?: SyncOptions) => Promise<SyncResult>;

  /**
   * Trigger xcodebuild on the synced source code.
   * Returns a ChildProcess-like object for streaming output.
   *
   * @example
   * const build = xcode.xcodebuild({ scheme: 'MyApp' });
   * build.stdout.on('data', (line) => console.log(line));
   * const { exitCode } = await build;
   */
  xcodebuild: (settings?: XcodeProjectConfig, options?: XcodeBuildOptions) => ExecChildProcess;

  /** Replay an existing build's logs, optionally following it to completion. */
  observeBuildLogs: (execId: string, options?: ExecLogOptions) => Promise<ExecLogResult>;

  /**
   * Run a one-shot shell command in the synced workspace.
   * Output and the remote exit code are streamed through the returned process.
   */
  run: (commandLine: string, options?: XcodeRunOptions) => ExecChildProcess;

  /**
   * Attach a simulator to this xcode instance.
   * After attaching, the latest installable build is installed on the simulator:
   * the latest xcodebuild build or the latest RBE build (whichever is newer),
   * unless that build's exact digest is already on the simulator.
   */
  attachSimulator: (
    simulator: IosInstance | { apiUrl: string; token: string },
  ) => Promise<SimulatorAttachResult>;

  /**
   * Return the currently attached simulator and latest installable build state.
   */
  getSimulator: () => Promise<SimulatorStatus>;

  /**
   * Upload the debug symbols of the latest build installed on the attached simulator to it,
   * so a debugger there resolves source lines and variables: load each returned path with
   * LLDB's `target symbols add`. Simulator builds keep their debug info on the Xcode instance,
   * out of the simulator's reach. Throws when no simulator is attached or it has no build
   * from this instance, and `SimulatorDebugSymbolsUnavailableError` when the instance predates
   * this feature.
   */
  syncSimulatorDebugSymbols: () => Promise<SimulatorDebugSymbols>;

  /** Disconnect the simulator, keeping both instances and installed apps. */
  detachSimulator: () => Promise<SimulatorStatus>;

  /**
   * Attach a macOS instance to this xcode instance. Builds for the macosx sdk then install on it
   * and launch, sending only what changed since the previous install.
   */
  attachMacOS: (macos: MacosInstance | { apiUrl: string; token: string }) => Promise<MacOSStatus>;

  /** Return the attached macOS instance, if any. */
  getMacOS: () => Promise<MacOSStatus>;

  /** Disconnect the macOS instance, keeping both instances and installed apps. */
  detachMacOS: () => Promise<MacOSStatus>;

  /**
   * Return the Xcode this sandbox builds with and the Xcodes installed on its node.
   * Throws XcodeSelectionUnsupportedError on a sandbox whose daemon predates selection.
   */
  getXcode: () => Promise<XcodeStatus>;

  /**
   * Bind the sandbox to an installed Xcode, by major ("27", that major's newest GA, never a
   * beta) or by major.minor ("27.1", an exact version). Switching resets every
   * synced project's DerivedData. Refused (HTTP 409) while a build, command, sync, or
   * the RBE stack is running, and (HTTP 400) when the version is not installed.
   */
  setXcode: (version: string) => Promise<XcodeSelectResult>;

  /** Return the sandbox's home directory and, when the daemon reports it, its Xcode. */
  getInfo: () => Promise<SandboxInfo>;

  /**
   * Give the sandbox the encryption key of its disk snapshot, and resolve with the restore's final
   * state. The snapshot keys stay the ones `spec.cache` named at creation. Call it once the
   * sandbox is ready, before syncing, building or selecting an Xcode: a restore that failed on the
   * key runs again with it only until work starts. Sending the same key again answers with the
   * restore that ran. Another key is refused with HTTP 409, unless the last restore failed on the
   * key. Throws XcodeSnapshotRequestUnavailableError on a sandbox whose image predates it.
   */
  restoreSnapshot: (options: XcodeSnapshotRestoreOptions) => Promise<XcodeInstanceSnapshot>;

  /**
   * Start the instance's embedded Bazel Remote Build Execution stack.
   * Idempotent: returns the running status when already up.
   */
  startRbe: (opts?: RbeStartOptions) => Promise<RbeStatus>;

  /** Return the current RBE stack status. */
  getRbe: () => Promise<RbeStatus>;

  /** Stop the RBE stack. */
  stopRbe: () => Promise<RbeStatus>;

  /**
   * Open a local TCP listener bridged to the instance's RBE gRPC frontend
   * over a multiplexed websocket. Point bazel at it with
   * --remote_executor=grpc://127.0.0.1:<port>.
   */
  startRbeTunnel: (opts?: RbeTunnelOptions) => Promise<Tunnel>;

  /**
   * Upload the latest successful RBE build's app as an asset: the daemon
   * packages the build's .app as a tar.gz (the same artifact format
   * xcodebuild uploads produce) and pushes it to asset storage. Call after
   * `bazel build --config=limrun` succeeds. The build is recorded on the
   * instance asynchronously moments after bazel reports success, so the
   * brief no-build window right after bazel exits is retried automatically.
   */
  uploadLatestRbeBuild: (opts: RbeUploadOptions) => Promise<RbeUploadResult>;

  /**
   * List the Bazel invocations currently building on the RBE stack. Poll this
   * to discover new builds (e.g. to auto-upload on build end).
   */
  getActiveRbeBuilds: () => Promise<RbeActiveBuild[]>;

  /**
   * List the instance's recent Bazel invocations: in flight plus a bounded
   * number of recently finished ones with their terminal status. Poll this to
   * react to build ends (live streams are removed the moment a build ends, so
   * the recent view is the reliable discovery surface). Retention is scoped
   * to the RBE session: stopping the stack clears it. Durable history lives
   * in the build records.
   */
  getRecentRbeBuilds: () => Promise<RbeBuildSummary[]>;

  /**
   * Wait for a Bazel invocation to finish and return its terminal summary.
   * Subscribes to the invocation's build event stream (which replays from the
   * start, so subscribing any time before the build ends is safe) and resolves
   * on the terminal event. Rejects when the stream drops or cannot be reached,
   * typically because the build already ended and its live stream was removed,
   * and on abort via the optional signal. There is no internal retry; the
   * caller owns that policy (re-subscribe while the invocation is still listed
   * active, else treat the outcome as unknown).
   */
  waitForRbeBuildEnd: (invocationId: string, opts?: { signal?: AbortSignal }) => Promise<RbeBuildEnd>;

  /**
   * Create a new iOS simulator instance and attach it to this xcode instance.
   * Deletes the simulator if attach fails so it is never leaked. Returns the new
   * simulator's instance id (record it for teardown) and the instance itself.
   * `device` selects the simulator, for example `{ model: 'ipad' }` or an
   * OSVersion clue. The simulator always gets no delegated permissions.
   */
  attachNewSimulator: (
    device?: Pick<IosInstanceCreateParams.Spec, 'model' | 'clues'>,
  ) => Promise<{ iosInstanceId: string; simulator: IosInstance }>;

  /** Best-effort delete of a simulator instance. Never throws; returns success. */
  deleteSimulator: (iosInstanceId: string) => Promise<boolean>;
};

export type XcodeCreateClientParams =
  | { instance: XcodeInstance; logLevel?: LogLevel }
  | {
      apiUrl: string;
      token: string | TokenSource;
      /** The instance behind apiUrl. With it, a command cut short reports why the instance ended. */
      instanceId?: string;
      logLevel?: LogLevel;
    };

/** Create an Xcode instance with a persistent disk snapshot. */
export type XcodeInstanceCreateParamsWithSnapshot = Omit<XcodeInstanceCreateParams, 'spec'> & {
  spec?: XcodeInstanceCreateParams['spec'] & {
    snapshot?: XcodeSnapshotConfig;
    /** @deprecated Use snapshot instead. */
    cache?: XcodeCacheConfig;
  };
};

/** @deprecated Use XcodeInstanceCreateParamsWithSnapshot instead. */
export type XcodeInstanceCreateParamsWithCache = XcodeInstanceCreateParamsWithSnapshot;

function normalizeWorkspaceRelativePath(remotePath: string): string {
  if (
    remotePath === '' ||
    remotePath.startsWith('/') ||
    remotePath.includes('\\') ||
    remotePath.includes('\0')
  ) {
    throw new Error(`invalid sandbox home path from server: ${remotePath}`);
  }
  const parts = remotePath.split('/');
  if (parts.some((part) => part === '' || part === '.' || part === '..')) {
    throw new Error(`invalid sandbox home path from server: ${remotePath}`);
  }
  return parts.join('/');
}

async function fetchSandboxInfo(apiUrl: string, token: string | TokenSource): Promise<SandboxInfo> {
  const res = await nodeProxyTransport.fetch(`${apiUrl}/info`, {
    method: 'GET',
    headers: {
      Authorization: await bearer(token),
    },
  });
  const body = await readJsonResponse<{ homeDir?: string; xcode?: XcodeInfo }>(res, 'GET /info');
  if (!body.homeDir) {
    throw new Error('GET /info response is missing homeDir');
  }
  return {
    homeDir: normalizeWorkspaceRelativePath(body.homeDir),
    ...(body.xcode ? { xcode: body.xcode } : {}),
  };
}

/**
 * Derives the websocket URL of limbuild's /rbe/tunnel endpoint from the
 * instance apiUrl, mirroring deriveReverseTunnelUrl in ios-client.ts.
 */
export function deriveRbeTunnelUrl(apiUrl: string): string {
  const url = new URL(apiUrl);
  if (url.protocol === 'https:') {
    url.protocol = 'wss:';
  } else if (url.protocol === 'http:') {
    url.protocol = 'ws:';
  } else {
    throw new Error(`Unsupported apiUrl protocol for rbe tunnel: ${url.protocol}`);
  }
  url.pathname = `${url.pathname.replace(/\/+$/, '')}/rbe/tunnel`;
  url.search = '';
  url.hash = '';
  // The tunnel layer (startMultiplexedTcpTunnel) appends mode=multiplexed to
  // the URL itself, so we don't set it here.
  return url.toString();
}

/**
 * Raised when an `/rbe` request returns 404. limbuild's `/rbe` routes only
 * exist on builds with remote-execution support, so a 404 there means RBE is
 * unavailable on this instance (an older limbuild, or the wrong environment) —
 * NOT that the instance is missing. Kept distinct from NotFoundError so the CLI
 * does not mistake it for a vanished instance and spin up replacements.
 */
export class RbeUnsupportedError extends LimrunError {
  constructor(operation: string) {
    super(
      `Remote build execution is not available on this Xcode instance (${operation} returned 404). ` +
        'Its limbuild may predate RBE support, or you may be targeting the wrong environment ' +
        '(for example production instead of staging).',
    );
    this.name = 'RbeUnsupportedError';
  }
}

/**
 * Raised when an `/xcode` request returns 404: the sandbox's daemon predates Xcode
 * version selection. Distinct from NotFoundError for the same reason as
 * RbeUnsupportedError: the instance exists, only the feature is missing.
 */
export class XcodeSelectionUnsupportedError extends LimrunError {
  constructor(operation: string) {
    super(
      `Xcode version selection is not available on this sandbox (${operation} returned 404): ` +
        'its daemon predates Xcode selection. Create a new sandbox, or omit the Xcode version to build with its default.',
    );
    this.name = 'XcodeSelectionUnsupportedError';
  }
}

/** Reads an `/xcode` JSON response, mapping a 404 to XcodeSelectionUnsupportedError. */
function readXcodeResponse<T>(res: Response, operation: string): Promise<T> {
  return readOrUnsupported<T>(res, operation, (op) => new XcodeSelectionUnsupportedError(op));
}

/**
 * Reads an `/rbe` JSON response, mapping a 404 to RbeUnsupportedError (a route
 * 404 means RBE is not supported here, never a missing instance).
 */
function readRbeResponse<T>(res: Response, operation: string): Promise<T> {
  return readOrUnsupported<T>(res, operation, (op) => new RbeUnsupportedError(op));
}

/**
 * Reads a JSON response from a limbuild route that only newer daemons serve: a 404 there means
 * the feature is missing, never that the instance is (the caller's error class says which).
 */
async function readOrUnsupported<T>(
  res: Response,
  operation: string,
  unsupported: (operation: string) => Error,
): Promise<T> {
  if (res.status === 404) {
    await res.text().catch(() => undefined);
    throw unsupported(operation);
  }
  return readJsonResponse<T>(res, operation);
}

async function readJsonResponse<T>(res: Response, operation: string): Promise<T> {
  const text = await res.text();
  if (!res.ok) {
    throw directInstanceHttpError(operation, res.status, text, res.headers);
  }
  if (!text.trim()) {
    throw new Error(`${operation} returned an empty response`);
  }
  return JSON.parse(text) as T;
}

// XcodeBuildLog is one persisted build record from the director's
// GET /v1/xcode_instances/{id}/build_logs (operationId listXcodeInstanceBuildLogs).
// The record shape is shared with gradle; see BuildLog.
export type XcodeBuildLog = BuildLog;

// BazelBuildLog is one persisted Bazel RBE invocation record from the
// director's GET /v1/xcode_instances/{id}/bazel_build_logs (operationId
// listBazelInstanceBuildLogs). Same hand-written caveat as XcodeBuildLog.
export interface BazelBuildLog {
  /** Bazel invocation ID (UUID) from the build event stream. */
  id: string;

  /** Terminal status (SUCCEEDED, FAILED, CANCELLED, INCOMPLETE). */
  status: string;

  /** The build target patterns, if captured. */
  pattern?: string[];

  startedAt?: string;

  /** Wall-clock duration of the invocation, in milliseconds. */
  durationMs?: number;

  /** Error message captured on failure, if any. */
  error?: string;

  /** Short-lived presigned URL for fetching the plain-text Bazel output. */
  downloadUrl: string;

  /** Short-lived URL for the full JSON invocation summary. */
  metadataDownloadUrl: string;
}

export class XcodeInstances extends GeneratedXcodeInstances {
  /**
   * List the instance's persisted build logs.
   */
  listBuildLogs(id: string, options?: RequestOptions): APIPromise<XcodeBuildLog[]> {
    return this._client.get(path`/v1/xcode_instances/${id}/build_logs`, options);
  }

  /**
   * List the instance's persisted Bazel RBE invocation logs.
   */
  listBazelBuildLogs(id: string, options?: RequestOptions): APIPromise<BazelBuildLog[]> {
    return this._client.get(path`/v1/xcode_instances/${id}/bazel_build_logs`, options);
  }

  /** Create an Xcode instance, optionally restoring and saving a disk snapshot. */
  override create(
    params: XcodeInstanceCreateParamsWithSnapshot,
    options?: RequestOptions,
  ): APIPromise<XcodeInstance> {
    if (params.spec?.snapshot !== undefined) {
      const { snapshot, cache, ...spec } = params.spec;
      if (cache !== undefined) {
        throw new Error('Use either spec.snapshot or the legacy spec.cache, not both.');
      }
      return super.create(
        { ...params, spec: { ...spec, cache: snapshot } } as XcodeInstanceCreateParams,
        options,
      );
    }
    return super.create(params as XcodeInstanceCreateParams, options);
  }

  /** Current snapshot configuration and status. */
  getSnapshot(id: string, options?: RequestOptions): APIPromise<XcodeInstanceSnapshot> {
    return this.getCache(id, options)._thenUnwrap(snapshotFromCache);
  }

  /** Set the publication key once for an instance created with snapshot configuration. */
  bindSnapshotKey(id: string, key: string, options?: RequestOptions): APIPromise<XcodeInstanceSnapshot> {
    return this.bindCacheKey(id, key, options)._thenUnwrap(snapshotFromCache);
  }

  /** Follow disk snapshot restoration or publication until it reaches a terminal phase. */
  followSnapshot(id: string, options?: XcodeSnapshotFollowOptions): Promise<XcodeSnapshotFollowResult> {
    return followXcodeSnapshot(this.snapshotFollowTarget(id), options);
  }

  /** @deprecated Use getSnapshot instead. */
  getCache(id: string, options?: RequestOptions): APIPromise<XcodeInstanceCache> {
    return this._client.get<XcodeInstanceCache>(path`/v1/xcode_instances/${id}/cache`, options);
  }

  /**
   * @deprecated Use bindSnapshotKey instead.
   * Bind the destination key this instance publishes under at termination. Set once: binding
   * the same key again is accepted, a different one is rejected.
   *
   * The instance needs a stable directory to publish from, which only a create that asked for
   * caching allocates, so bind on an instance created with cache paths or a cache key.
   */
  bindCacheKey(id: string, key: string, options?: RequestOptions): APIPromise<XcodeInstanceCache> {
    return this._client.put<XcodeInstanceCache>(path`/v1/xcode_instances/${id}/cache`, {
      body: { key },
      ...options,
    });
  }

  /**
   * @deprecated Use followSnapshot instead.
   * Follow an instance's cache status until the chosen side reaches a terminal phase. Reports
   * every phase change through `onUpdate`, so a caller can show a restore as it happens.
   */
  followCache(id: string, options?: XcodeCacheFollowOptions): Promise<XcodeCacheFollowResult> {
    return followXcodeCache(this.snapshotFollowTarget(id), options);
  }

  private snapshotFollowTarget(id: string) {
    return {
      baseURL: this._client.baseURL,
      instanceId: id,
      getHeaders: async () => {
        const { req } = await this._client.buildRequest({
          method: 'get',
          path: path`/v1/xcode_instances/${id}/cache`,
        });
        return req.headers;
      },
    };
  }

  async createClient(params: XcodeCreateClientParams): Promise<XcodeClient> {
    let apiUrl: string;
    let token: string | TokenSource;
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

    const log = createDaemonLogger('[XcodeInstance]', params.logLevel ?? 'info');
    const client = this._client;
    const instanceId = 'instance' in params ? params.instance.metadata.id : params.instanceId;
    const instanceEnded =
      instanceId && instanceEndedProbe(instanceId, (id) => this.get(id, instanceLookupOptions));

    // Shared local closures. The methods below live in an object literal over
    // these closures (not `this`), so anything reused across methods is defined
    // here once and called from each method.
    const attachSimulatorImpl = async (
      simulator: IosInstance | { apiUrl: string; token: string },
    ): Promise<SimulatorAttachResult> => {
      let simApiUrl: string;
      let simToken: string;
      if ('status' in simulator) {
        if (!simulator.status.apiUrl) {
          throw new Error('Simulator instance not ready: apiUrl is not available');
        }
        simApiUrl = simulator.status.apiUrl;
        simToken = instanceToken(simulator);
      } else {
        simApiUrl = simulator.apiUrl;
        simToken = simulator.token;
      }
      const res = await nodeProxyTransport.fetch(`${apiUrl}/simulator`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: await bearer(token),
        },
        body: JSON.stringify({ apiUrl: simApiUrl, token: simToken }),
      });
      return readJsonResponse<SimulatorAttachResult>(res, 'POST /simulator');
    };

    const deleteSimulatorImpl = async (iosInstanceId: string): Promise<boolean> => {
      try {
        await client.iosInstances.delete(iosInstanceId);
        return true;
      } catch {
        return false;
      }
    };

    const attachNewSimulatorImpl: XcodeClient['attachNewSimulator'] = async (device) => {
      const simulator = await client.iosInstances.create({
        wait: true,
        spec: {
          ...(device?.model && { model: device.model }),
          ...(device?.clues && { clues: device.clues }),
          role: { permissions: [] },
        },
      });
      // The sim exists from here; if attach fails, delete it so we never leak an
      // orphan the caller can't reap.
      try {
        await attachSimulatorImpl(simulator);
      } catch (err) {
        await deleteSimulatorImpl(simulator.metadata.id);
        throw err;
      }
      return { iosInstanceId: simulator.metadata.id, simulator };
    };

    return {
      async pullFile(remotePath: string, localPath: string): Promise<void> {
        await pullBuildFile(apiUrl, token, remotePath, localPath);
      },
      async pullResultBundle(remotePath: string, localPath: string): Promise<void> {
        await pullResultBundle(
          (remote, local) => pullBuildFile(apiUrl, token, remote, local),
          remotePath,
          localPath,
        );
      },
      async sync(localCodePath: string, opts?: SyncOptions): Promise<SyncResult> {
        const { cacheKey, basisCacheDir } = deriveBasisCache(localCodePath, opts?.basisCacheDir);
        // Build state on the instance is tied to this folder's path. A name taken from the local
        // folder gives each worktree its own path, so none could reuse another's snapshot.
        const rootName = opts?.rootName ?? projectFolderName(localCodePath);
        const codeSyncOpts: FolderSyncOptions = {
          apiUrl,
          token,
          udid: cacheKey,
          install: opts?.install ?? true,
          ignoreFn: await createIgnoreFn(localCodePath, {
            basisCacheDir,
            log,
            xcodeDefaults: true,
            ...(opts?.include ? { include: opts.include } : {}),
            ...(opts?.ignore ? { additional: opts.ignore } : {}),
          }),
          basisCacheDir,
          watch: opts?.watch ?? true,
          launchMode: 'ForegroundIfRunning',
          log,
          // The limbuild workspace sync understands symlink entries; the
          // limulator app-install sync (ios-client.ts) does not and keeps
          // the default skip behavior.
          syncSymlinks: true,
          ...(opts?.additionalFiles && { additionalFiles: opts.additionalFiles }),
          ...(opts?.onSyncComplete ? { onSyncComplete: opts.onSyncComplete } : {}),
          ...(rootName ? { rootName } : {}),
        };

        const result = await syncFolderImpl(localCodePath, codeSyncOpts);
        const out: SyncResult = {};
        if (result.bytesSent !== undefined) {
          out.bytesSent = result.bytesSent;
        }
        if (result.stopWatching) {
          out.stopWatching = result.stopWatching;
        }
        return out;
      },

      xcodebuild(settings?: XcodeProjectConfig, options?: XcodeBuildOptions): ExecChildProcess {
        if (options?.reactNative?.devServerURL && settings?.configuration === 'Release') {
          throw new Error('reactNative.devServerURL is only supported for Debug builds');
        }
        if (options?.hotReload && settings?.configuration === 'Release') {
          throw new Error('hotReload is only supported for Debug builds');
        }
        if (
          options?.hotReload &&
          settings?.sdk !== undefined &&
          settings.sdk !== 'iphonesimulator' &&
          settings.sdk !== 'macosx'
        ) {
          throw new Error('hotReload requires the iphonesimulator or macosx sdk');
        }
        if (settings?.onlyTesting?.length && settings?.skipTesting?.length) {
          throw new Error('onlyTesting and skipTesting are mutually exclusive; pass one');
        }
        const testing = isTestingAction(settings?.action);
        if ((settings?.onlyTesting?.length || settings?.skipTesting?.length) && !testing) {
          throw new Error(
            "onlyTesting/skipTesting require action: 'build-for-testing' or 'test-without-building'",
          );
        }
        if (settings?.runTests === false && settings?.action !== 'build-for-testing') {
          throw new Error("runTests: false requires action: 'build-for-testing'");
        }
        if ((settings?.resultBundle || settings?.coverage) && !testing) {
          throw new Error(
            "resultBundle and coverage require action: 'build-for-testing' or 'test-without-building'",
          );
        }
        if (settings?.resultBundle && settings.runTests === false) {
          throw new Error('resultBundle needs a test run; it cannot be combined with runTests: false');
        }
        // Coverage lands in the result bundle; without a run it builds instrumented products.
        if (settings?.coverage && settings.runTests !== false && !settings.resultBundle) {
          throw new Error(
            'coverage is collected into the result bundle; set resultBundle too, or runTests: false',
          );
        }
        if (
          settings?.action === 'build-for-testing' &&
          settings.sdk !== undefined &&
          settings.sdk !== 'iphonesimulator'
        ) {
          throw new Error("action: 'build-for-testing' requires the iphonesimulator sdk");
        }
        if (options?.buildSettings) {
          validateBuildSettings(options.buildSettings);
        }
        const request: ExecRequest = {
          command: 'xcodebuild',
          ...(settings && { xcodebuild: settings }),
          ...(options?.xcodegen && { xcodegen: options.xcodegen }),
          ...(options?.reactNative && { reactNative: options.reactNative }),
          ...(options?.signing && { signing: options.signing }),
          ...(options?.cloudSigning && { cloudSigning: options.cloudSigning }),
          // The SDK calls this App Store; limbuild's existing wire field remains
          // testflight until the exec API is revised separately.
          ...(options?.appstore && { testflight: options.appstore }),
          ...(options?.buildSettings && { buildSettings: options.buildSettings }),
          ...(options?.env?.length && { env: options.env }),
          ...(options?.envFromSecret && { envFromSecret: options.envFromSecret }),
          ...(options?.fileFromSecret && { fileFromSecret: options.fileFromSecret }),
          ...(options?.gitInit !== undefined && { gitInit: options.gitInit }),
          ...(options?.hotReload && { hotReload: true }),
          ...(options?.logProcessor && { logProcessor: options.logProcessor }),
          ...(options?.webhook && { webhook: options.webhook }),
        };

        // One options object for both exec call sites, so a future per-exec
        // option cannot be added to one branch and silently dropped from the
        // other.
        const execOptions = {
          apiUrl,
          token,
          log,
          ...(instanceEnded && { instanceEnded }),
          ...(options?.onXctestEvent && { onXctestEvent: options.onXctestEvent }),
        };

        if (options?.upload) Object.assign(request, normalizeAssetUpload(options.upload));

        return exec(request, execOptions);
      },

      run: createBuildRun({ apiUrl, token, log, ...(instanceEnded && { instanceEnded }) }),
      ...createEnvApi({ apiUrl, token }),
      observeBuildLogs(execId: string, options?: ExecLogOptions): Promise<ExecLogResult> {
        return observeExecLogs(execId, { apiUrl, token, log, ...options });
      },

      async getSimulator(): Promise<SimulatorStatus> {
        const res = await nodeProxyTransport.fetch(`${apiUrl}/simulator`, {
          method: 'GET',
          headers: {
            Authorization: await bearer(token),
          },
        });
        return readJsonResponse<SimulatorStatus>(res, 'GET /simulator');
      },

      async syncSimulatorDebugSymbols(): Promise<SimulatorDebugSymbols> {
        // The instance links and uploads the symbols before it answers, which takes minutes
        // for a large app.
        const res = await nodeProxyTransport.fetchLongRequest(`${apiUrl}/simulator/debug-symbols`, {
          method: 'POST',
          headers: { Authorization: await bearer(token) },
        });
        return readOrUnsupported<SimulatorDebugSymbols>(
          res,
          'POST /simulator/debug-symbols',
          (op) => new SimulatorDebugSymbolsUnavailableError(op),
        );
      },

      async detachSimulator(): Promise<SimulatorStatus> {
        const res = await nodeProxyTransport.fetch(`${apiUrl}/simulator`, {
          method: 'DELETE',
          headers: { Authorization: await bearer(token) },
        });
        return readOrUnsupported<SimulatorStatus>(
          res,
          'DELETE /simulator',
          (op) => new DeviceDetachUnavailableError(op),
        );
      },

      attachSimulator: attachSimulatorImpl,
      attachNewSimulator: attachNewSimulatorImpl,
      deleteSimulator: deleteSimulatorImpl,

      async attachMacOS(macos: MacosInstance | { apiUrl: string; token: string }): Promise<MacOSStatus> {
        let macosApiUrl: string;
        let macosToken: string;
        if ('status' in macos) {
          if (!macos.status.apiUrl) {
            throw new Error('macOS instance not ready: apiUrl is not available');
          }
          macosApiUrl = macos.status.apiUrl;
          macosToken = instanceToken(macos);
        } else {
          macosApiUrl = macos.apiUrl;
          macosToken = macos.token;
        }
        const res = await nodeProxyTransport.fetch(`${apiUrl}/macos`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: await bearer(token) },
          body: JSON.stringify({ apiUrl: macosApiUrl, token: macosToken }),
        });
        return readJsonResponse<MacOSStatus>(res, 'POST /macos');
      },

      async getMacOS(): Promise<MacOSStatus> {
        const res = await nodeProxyTransport.fetch(`${apiUrl}/macos`, {
          method: 'GET',
          headers: { Authorization: await bearer(token) },
        });
        return readJsonResponse<MacOSStatus>(res, 'GET /macos');
      },

      async detachMacOS(): Promise<MacOSStatus> {
        const res = await nodeProxyTransport.fetch(`${apiUrl}/macos`, {
          method: 'DELETE',
          headers: { Authorization: await bearer(token) },
        });
        return readJsonResponse<MacOSStatus>(res, 'DELETE /macos');
      },

      async restoreSnapshot({
        encryptionKey,
        onUpdate,
        timeoutMs = XCODE_RESTORE_TIMEOUT_MS,
      }: XcodeSnapshotRestoreOptions): Promise<XcodeInstanceSnapshot> {
        let reported = '';
        let last: XcodeInstanceCache | undefined;
        await followDaemonSnapshot<XcodeDaemonSnapshotReport>({
          apiUrl,
          token,
          request: { encryptionKey },
          timeoutMs,
          onStatus: (report) => {
            const cache = cacheFromDaemon(report);
            last = cache;
            const seen = `${cache.restore.phase}/${cache.restore.reason ?? ''}`;
            if (seen !== reported) {
              reported = seen;
              onUpdate?.(snapshotFromCache(cache));
            }
            return isRestoreTerminal(cache.restore.phase);
          },
          unavailableError: () => new XcodeSnapshotRequestUnavailableError(),
          timeoutError: () =>
            new XcodeSnapshotTimeoutError(new XcodeCacheTimeoutError('restore', timeoutMs, last)),
        });
        return snapshotFromCache(last!);
      },

      async getXcode(): Promise<XcodeStatus> {
        const res = await nodeProxyTransport.fetch(`${apiUrl}/xcode`, {
          method: 'GET',
          headers: {
            Authorization: await bearer(token),
          },
        });
        return readXcodeResponse<XcodeStatus>(res, 'GET /xcode');
      },

      async setXcode(version: string): Promise<XcodeSelectResult> {
        const res = await nodeProxyTransport.fetch(`${apiUrl}/xcode`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: await bearer(token),
          },
          body: JSON.stringify({ version }),
        });
        return readXcodeResponse<XcodeSelectResult>(res, 'POST /xcode');
      },

      getInfo: () => fetchSandboxInfo(apiUrl, token),

      async startRbe(opts?: RbeStartOptions): Promise<RbeStatus> {
        const res = await nodeProxyTransport.fetch(`${apiUrl}/rbe`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: await bearer(token),
          },
          body: JSON.stringify(opts ?? {}),
        });
        return readRbeResponse<RbeStatus>(res, 'POST /rbe');
      },

      async getRbe(): Promise<RbeStatus> {
        const res = await nodeProxyTransport.fetch(`${apiUrl}/rbe`, {
          method: 'GET',
          headers: {
            Authorization: await bearer(token),
          },
        });
        return readRbeResponse<RbeStatus>(res, 'GET /rbe');
      },

      async stopRbe(): Promise<RbeStatus> {
        const res = await nodeProxyTransport.fetch(`${apiUrl}/rbe`, {
          method: 'DELETE',
          headers: {
            Authorization: await bearer(token),
          },
        });
        return readRbeResponse<RbeStatus>(res, 'DELETE /rbe');
      },

      async startRbeTunnel(opts?: RbeTunnelOptions): Promise<Tunnel> {
        return startTcpTunnel(
          deriveRbeTunnelUrl(apiUrl),
          token,
          opts?.host ?? '127.0.0.1',
          opts?.port ?? DEFAULT_RBE_TUNNEL_PORT,
          {
            mode: 'multiplexed',
            logLevel: opts?.logLevel ?? params.logLevel ?? 'info',
          },
        );
      },

      async uploadLatestRbeBuild(opts: RbeUploadOptions): Promise<RbeUploadResult> {
        const body = normalizeAssetUpload(opts);

        const post = async (): Promise<{ appName: string; bundleId?: string }> => {
          // The daemon uploads to asset storage before responding, so this
          // request can go minutes without response bytes.
          const res = await nodeProxyTransport.fetchLongRequest(`${apiUrl}/rbe/upload`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: await bearer(token),
            },
            body: JSON.stringify(body),
          });
          if (res.status === 404) {
            // A vanished instance and a limbuild that predates the endpoint
            // 404 indistinguishably (identical bodies), and neither is the
            // RbeUnsupportedError case (the daemon may well support /rbe),
            // hence a plain two-cause error.
            await res.text().catch(() => undefined);
            throw new Error(
              'POST /rbe/upload returned 404: the instance may no longer exist, or its limbuild ' +
                'predates RBE upload support. Recreate the instance and retry.',
            );
          }
          return readJsonResponse<{ appName: string; bundleId?: string }>(res, 'POST /rbe/upload');
        };

        // Build recording is asynchronous on the daemon (it lands moments
        // after bazel reports success), so the no-build 400 fired right at
        // build end is as transient as a gateway blip; retry both classes.
        const retryOn = (err: unknown) =>
          isTransientError(err) ||
          (isDirectInstanceHttpError(err, 400) && /no successful RBE app build/i.test(err.body));
        const result = await retryTransient(post, { retryOn });
        return result;
      },

      async getActiveRbeBuilds(): Promise<RbeActiveBuild[]> {
        const res = await nodeProxyTransport.fetch(`${apiUrl}/rbe/builds/active`, {
          method: 'GET',
          headers: {
            Authorization: await bearer(token),
          },
        });
        // readRbeResponse: a 404 here means a limbuild that predates this
        // route, not a vanished instance (same trap as the other /rbe routes).
        return readRbeResponse<RbeActiveBuild[]>(res, 'GET /rbe/builds/active');
      },

      async getRecentRbeBuilds(): Promise<RbeBuildSummary[]> {
        const res = await nodeProxyTransport.fetch(`${apiUrl}/rbe/builds/recent`, {
          method: 'GET',
          headers: {
            Authorization: await bearer(token),
          },
        });
        // readRbeResponse: a 404 here means a limbuild that predates this
        // route, not a vanished instance (same trap as the other /rbe routes).
        return readRbeResponse<RbeBuildSummary[]>(res, 'GET /rbe/builds/recent');
      },

      waitForRbeBuildEnd(invocationId: string, opts?: { signal?: AbortSignal }): Promise<RbeBuildEnd> {
        return new Promise<RbeBuildEnd>((resolve, reject) => {
          if (opts?.signal?.aborted) {
            reject(new Error(`waiting for build ${invocationId} was aborted`));
            return;
          }
          // Both settle paths close the source: eventsource-client
          // auto-reconnects otherwise, which would retry-loop against the
          // stream once the daemon removes it.
          let settled = false;
          const cleanup = () => {
            eventSource.close();
            opts?.signal?.removeEventListener('abort', onAbort);
          };
          const settleResolve = (end: RbeBuildEnd) => {
            if (settled) return;
            settled = true;
            cleanup();
            resolve(end);
          };
          const settleReject = (err: Error) => {
            if (settled) return;
            settled = true;
            cleanup();
            reject(err);
          };
          const onAbort = () => settleReject(new Error(`waiting for build ${invocationId} was aborted`));
          const eventSource = createEventSource({
            url: `${apiUrl}/exec/${invocationId}/events`,
            fetch: sseFetch(
              async (input, init) => {
                const headers = { ...init?.headers, Authorization: await bearer(token) };
                return nodeProxyTransport.fetch(input, { ...init, headers });
              },
              (err) =>
                settleReject(
                  new Error(
                    `build event stream for ${invocationId} is unreachable: ${
                      err instanceof Error ? err.message : err
                    }`,
                  ),
                ),
            ),
            onMessage: (message) => {
              if (message.event !== 'end') {
                return; // meta and log frames
              }
              let end: RbeBuildEnd;
              try {
                end = JSON.parse(message.data) as RbeBuildEnd;
              } catch (err) {
                settleReject(new Error(`invalid build end event for ${invocationId}: ${err}`));
                return;
              }
              settleResolve(end);
            },
            onDisconnect: () => {
              settleReject(
                new Error(
                  `build event stream for ${invocationId} ended without a terminal event ` +
                    '(the build may have finished and its live stream been removed)',
                ),
              );
            },
          });
          opts?.signal?.addEventListener('abort', onAbort, { once: true });
        });
      },
    };
  }
}
