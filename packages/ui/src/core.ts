export { createDeviceStream, type DeviceStream } from './core/device-stream';
export type {
  DeviceStreamOptions,
  DeviceStreamLiveOptions,
  DeviceStreamState,
  DeviceStreamTransport,
  DeviceFrameSink,
  StreamDisplay,
} from './core/stream-options';
export type {
  RemoteControlConnectionState,
  ImperativeKeyboardEvent,
  ScreenshotData,
  MicrophoneState,
  CameraStreamStats,
  GuestSimulator,
} from './core/stream-types';
export {
  watchGuestSimulators,
  guestSimulatorConnection,
  type WatchGuestSimulatorsOptions,
  type GuestSimulatorConnection,
} from './core/guest-simulators';
export type {
  PlaybackStats,
  PlaybackVideoStats,
  PlaybackAudioStats,
  PlaybackTrackStats,
} from './core/playback-stats';
export type { CameraCaptureInfo, CameraFacingMode, CameraRequest, CameraResult } from './core/camera';
export type { AxSnapshot, AxElement, AxRect, AxSelectors, AxPlatform } from './core/ax-tree';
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
export type { AndroidElementTreeOptions, AxStatus } from './core/ax-fetcher';
export type { DuoState, DuoOrientation, DuoDisplay } from './core/duo';
export {
  createTouchControlMessage,
  createTwoFingerTouchControlMessage,
  createInjectKeycodeMessage,
  createInjectTextMessage,
  createSetClipboardMessage,
} from './core/webrtc-messages';
export {
  createDisplayTouchMessage,
  getDuoDisplay,
  duoDisplayTurns,
  flatDisplayTouch,
  panelTouch,
  DuoTouchController,
  HingeSender,
} from './core/duo';
export { ANDROID_KEYS, AMOTION_EVENT, CONTROL_MSG_TYPE } from './core/constants';
