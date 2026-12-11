// Frameless entry: identical API, but no bundled device artwork. Pass `assets`
// to add frames or boot logos.
export { RemoteControl } from './components/remote-control';
export type {
  PlaybackStats,
  PlaybackTrackStats,
  PlaybackVideoStats,
  PlaybackAudioStats,
} from './core/playback-stats';
export type {
  RemoteControlProps,
  RemoteControlHandle,
  RemoteControlAssets,
  RemoteControlPlatformAssets,
  RemoteControlConnectionState,
  MicrophoneState,
  CameraStreamStats,
} from './components/remote-control';
export type { GuestSimulator } from './core/stream-types';
export {
  watchGuestSimulators,
  guestSimulatorConnection,
  type WatchGuestSimulatorsOptions,
  type GuestSimulatorConnection,
} from './core/guest-simulators';
export { useGuestSimulators } from './core/use-guest-simulators';
export type { CameraCaptureInfo, CameraFacingMode, CameraRequest, CameraResult } from './core/camera';

// Accessibility / inspect-mode types and helpers. Exported so customers can
// build their own side panels, search UIs, or agent-driven inspectors on top
// of the snapshots delivered via `onAxSnapshotChange`.
export type { AxSnapshot, AxElement, AxRect, AxSelectors, AxPlatform } from './core/ax-tree';
export type { AndroidElementTreeOptions, AxStatus } from './core/ax-fetcher';
export {
  axElementAtPoint,
  axElementSelectorExpression,
  axElementSummary,
  axElementsEqual,
  axSnapshotsEqual,
  clampAxFrameForScreen,
  normalizeAndroidTree,
  normalizeIosTree,
  AX_UNAVAILABLE_ERROR,
} from './core/ax-tree';
