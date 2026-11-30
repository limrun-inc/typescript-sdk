// File generated from our OpenAPI spec by Stainless. See CONTRIBUTING.md for details.

export { Limrun as default } from './client';

export { type Uploadable, toFile } from './core/uploads';
export { DeviceDetachUnavailableError } from './device-detach';
export { SimulatorDebugSymbolsUnavailableError } from './simulator-debug-symbols';
export { APIPromise } from './core/api-promise';
export { Limrun, type ClientOptions } from './client';
export {
  XcodeSnapshots,
  IOSSnapshots,
  GradleSnapshots,
  type XcodeSnapshot,
  type GradleSnapshot,
  type IOSSnapshot,
  type SnapshotList,
  type SnapshotListParams,
} from './resources/snapshots';
export {
  SupportTickets,
  type SupportTicket,
  type SupportTicketCreateParams,
} from './resources/support-tickets';
export { PagePromise } from './core/pagination';
export * from './instance-client';
export * as Ios from './ios-client';
export {
  isTerminalDestinationTunnelError,
  type DestinationTcpTunnel,
  type DestinationTcpTunnelOptions,
} from './destination-tunnel-dialer';
export {
  runTunnel,
  type TunnelConnector,
  type TunnelConnectorEvent,
  type TunnelConnectorOptions,
} from './tunnel-connector';
export {
  decodeDestinationTunnelInspectionSSEEvent,
  deriveDestinationTunnelInspectionURL,
  startDestinationTunnelInspectionStream,
  type DestinationTunnelInspectionBodyEvent,
  type DestinationTunnelInspectionComplete,
  type DestinationTunnelInspectionErrorCallback,
  type DestinationTunnelInspectionEvent,
  type DestinationTunnelInspectionEventCallback,
  type DestinationTunnelInspectionExtension,
  type DestinationTunnelInspectionGap,
  type DestinationTunnelInspectionMetadataEvent,
  type DestinationTunnelInspectionStream,
  type DestinationTunnelInspectionStreamOptions,
} from './destination-tunnel-inspection';
export {
  DestinationTunnelHARAssembler,
  type DestinationTunnelHAREntry,
  type DestinationTunnelHARExtension,
} from './destination-tunnel-har';
export {
  validateDestinationTunnelSelectors,
  normalizeDestinationTunnelInspection,
  disabledDestinationTunnelInspection,
  destinationTunnelConfigHash,
  DestinationTunnelSelectorError,
  DESTINATION_TUNNEL_DEFAULT_MAX_BODY_BYTES,
  DESTINATION_TUNNEL_DEFAULT_TTL_SECONDS,
  DESTINATION_TUNNEL_DEFAULT_WINDOW,
  DESTINATION_TUNNEL_MAX_BODY_BYTES,
  DESTINATION_TUNNEL_MAX_TTL_SECONDS,
  type DestinationTunnelInspectionConfig,
  type DestinationTunnelTransportRequest,
  type DestinationTunnelTransportResult,
  type DestinationTunnelSelectors,
  type DestinationTunnelSelectorReport,
  type DestinationTunnelSelectorErrorCode,
  type DestinationTunnelBindReport,
} from './destination-tunnel';
export {
  startHttpProxy,
  startForwardHttpProxy,
  type HttpProxy,
  type StartHttpProxyOptions,
  type StartForwardHttpProxyOptions,
} from './http-proxy';
export { deriveTargetHttpPortUrlPrefix } from './target-http-port';
export {
  prepareMaestroRun,
  isMaestroRunnerRunning,
  waitForMaestroRunner,
  maestroSpawnOptions,
  MAESTRO_RUNNER_BUNDLE_ID,
  MAESTRO_RUNNER_PORT,
  type MaestroRun,
} from './ios-maestro';
export {
  startArgentBridge,
  ARGENT_PROVIDER_CAPABILITIES,
  type ArgentBridge,
  type ArgentBridgeClient,
  type ArgentBridgeOptions,
} from './ios-argent';
export { buildSettingKeyPattern, parseBuildSettingEntries, validateBuildSettings } from './build-settings';
export {
  exec,
  type ExecRequest,
  type XcodeBuildExecRequest,
  type GradleAndroidABI,
  type GradleBuildExecRequest,
  type GradlePlaystoreConfig,
  type GradleReactNativeConfig,
  type GradleSigningConfig,
  type ExecOptions,
  type ExecResult,
  type ExecChildProcess,
  type AppStoreEvent,
  type AppStoreConnectInlineKey,
  type AppStoreConnectKey,
  type AppStoreConnectKeySecret,
  type AppStoreConnectTeamKey,
  type AppStoreUploadConfig,
  type PlaystoreEvent,
  type WebhookConfig,
  type XctestCaseEvent,
  type XctestEvent,
  type XctestResultBundle,
  type XctestSummaryEvent,
} from './exec-client';
export {
  type XcodeCreateClientParams,
  type XcodeClient,
  type RbeStatus,
  type RbeStartOptions,
  type RbeTunnelOptions,
  type RbeInstallResult,
  type RbeUploadOptions,
  type RbeUploadResult,
  type RbeActiveBuild,
  type RbeBuildEnd,
  type RbeBuildSummary,
  type Tunnel,
  RbeUnsupportedError,
  XcodeSelectionUnsupportedError,
  deriveRbeTunnelUrl,
  DEFAULT_RBE_TUNNEL_PORT,
  type XcodeInfo,
  type XcodeStatus,
  type XcodeSelectResult,
  type SandboxInfo,
  type XcodeProjectConfig,
  type XcodeBuildOptions,
  type XcodeRunOptions,
  type XcodeGenConfig,
  type XcodeSigningConfig,
  type XcodeCloudSigningConfig,
  type XcodeCloudSigningMethod,
  type ReactNativeBuildConfig,
  type SimulatorAttachResult,
  type SimulatorDebugSymbols,
  type SimulatorStatus,
  type SimulatorBuildStatus,
  type SimulatorAttachment,
  type SimulatorDeviceInfo,
  type SimulatorInstallState,
  type MacOSAttachment,
  type MacOSStatus,
  type XcodeBuildLog,
  type BazelBuildLog,
  type XcodeInstanceCreateParamsWithSnapshot,
  type XcodeInstanceCreateParamsWithCache,
} from './resources/xcode-instances-helpers';
export { projectIdentity, projectFolderName, type ProjectIdentity } from './project-identity';
export {
  type GradleCreateClientParams,
  type GradleClient,
  type EmulatorStatus,
  type GradleSyncOptions,
  type GradleBuildOptions,
  type GradleRunOptions,
  type GradleBuildLog,
} from './resources/gradle-instances-helpers';
export {
  type MacosCreateClientParams,
  type MacosClient,
  type MacosPoint,
  type MacosModifier,
  type MacosSshAccess,
  type MacosSnapshotRestoreOptions,
  type MacosSnapshotProgress,
  type MacosTunnelOptions,
  type MacosRecordingOptions,
  type MacosRecordingDestination,
  type MacosStreamHandlers,
  type MacosLaunchMode,
  type MacosLaunchAppOptions,
  type MacosLaunchAppResult,
  type MacosInstalledApp,
  type MacosSyncOptions,
  type MacosSyncResult,
  type MacosFileEntry,
  type PullResult,
} from './resources/macos-instances-helpers';
export { type AssetUploadOptions } from './resources/daemon-client-shared';
export {
  type SessionArtifact,
  type SessionArtifactKind,
  type SessionLogLine,
  type SessionEvent,
  type SessionEventType,
  type PerformanceSample,
  type PerformanceThread,
} from './resources/session-artifacts';
export { SessionStreamLostError, SessionStreamRejectedError } from './internal/session-stream';
export {
  LIMRUN_DIR,
  TRY_IMPORT_LINE,
  findBazelWorkspaceRoot,
  inferBuildTarget,
  detectBazelMajorVersion,
  isBazel9OrLater,
  renderXcodeConfigBuild,
  renderLimrunBazelrc,
  ensureTryImport,
  writeRbeWorkspaceFiles,
  type RbeWorkspaceFiles,
} from './rbe-workspace';
export {
  isTransientError,
  retryTransient,
  waitForRbeRunning,
  defaultSleep,
  type Sleep,
  type RunningRbeStatus,
} from './rbe-session';
export {
  followXcodeCache,
  isRestoreTerminal,
  isRestoreFailure,
  isSaveTerminal,
  isCacheTerminal,
  XcodeCacheTimeoutError,
  XcodeCacheGoneError,
  type XcodeCacheConfig,
  type XcodeInstanceCache,
  type XcodeCacheRestoreStatus,
  type XcodeCacheSaveStatus,
  type XcodeCacheRestorePhase,
  type XcodeCacheSavePhase,
  type XcodeCacheSkippedKey,
  type XcodeCacheSide,
  type XcodeCacheFollowOptions,
  type XcodeCacheFollowResult,
  type XcodeCacheFollowTarget,
} from './xcode-cache';
export {
  followXcodeSnapshot,
  isSnapshotTerminal,
  XcodeSnapshotTimeoutError,
  XcodeSnapshotGoneError,
  type XcodeSnapshotConfig,
  type XcodeInstanceSnapshot,
  type XcodeSnapshotRestoreStatus,
  type XcodeSnapshotSaveStatus,
  type XcodeSnapshotRestorePhase,
  type XcodeSnapshotSavePhase,
  type XcodeSnapshotSkippedKey,
  type XcodeSnapshotSide,
  type XcodeSnapshotFollowOptions,
  type XcodeSnapshotFollowResult,
  type XcodeSnapshotFollowTarget,
} from './xcode-snapshot';
export {
  type IosSnapshotConfig,
  type IosInstanceSnapshot,
  type IosSnapshotRestoreStatus,
  type IosSnapshotSaveStatus,
  type IosSnapshotRestorePhase,
  type IosSnapshotSavePhase,
} from './ios-snapshot';
export {
  followGradleSnapshot,
  isGradleRestoreTerminal,
  isGradleSaveTerminal,
  isGradleSnapshotTerminal,
  GradleSnapshotGoneError,
  GradleSnapshotRequestUnavailableError,
  GradleSnapshotTimeoutError,
  type GradleSnapshotConfig,
  type GradleSnapshotRequest,
  type GradleSnapshotRestoreOptions,
  type GradleInstanceSnapshot,
  type GradleSnapshotRestoreStatus,
  type GradleSnapshotSaveStatus,
  type GradleSnapshotRestorePhase,
  type GradleSnapshotSavePhase,
  type GradleSnapshotSkippedKey,
  type GradleSnapshotSide,
  type GradleSnapshotFollowOptions,
  type GradleSnapshotFollowResult,
  type GradleSnapshotFollowTarget,
} from './gradle-snapshot';
export {
  LimrunError,
  APIError,
  APIConnectionError,
  APIConnectionTimeoutError,
  APIUserAbortError,
  NotFoundError,
  ConflictError,
  RateLimitError,
  BadRequestError,
  AuthenticationError,
  InternalServerError,
  PermissionDeniedError,
  UnprocessableEntityError,
} from './core/error';
export { isDirectInstanceHttpError, type DirectInstanceHttpError } from './internal/direct-instance-errors';

export { type AssetUpload, type BuildUpload } from './lib/asset-permissions';

export * from './resources/secrets';
