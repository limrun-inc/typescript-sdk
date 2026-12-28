import type { AxSnapshot } from './ax-tree';
import type { AndroidElementTreeOptions, AxStatus } from './ax-fetcher';
import type { CameraCaptureInfo } from './camera';
import type { DuoState } from './duo';
import type { PlaybackStats } from './playback-stats';
import type { CameraStreamStats, MicrophoneState, RemoteControlConnectionState } from './stream-types';
import type { DevicePlatform } from './stream-utils';

export type StreamDisplay = 'primary' | 'inner';

export interface DeviceFrameSink {
  /** The source is borrowed for this call. Copy it before returning if retaining a frame. */
  present(source: CanvasImageSource, width: number, height: number, display: StreamDisplay): void;
}

export interface DeviceStreamState {
  connection: RemoteControlConnectionState | 'idle';
  videoReady: boolean;
  controlReady: boolean;
  duo: boolean;
  duoState: DuoState | null;
  duoError?: string;
}

export interface DeviceStreamTransport {
  /** Return a fresh, unopened or open WebSocket for each attempt. The client owns its lifetime. */
  connect(): WebSocket | Promise<WebSocket>;
  /** Optional authoritative lifecycle check. Omit when the proxy cannot distinguish termination. */
  isTerminated?(): Promise<boolean>;
}

/** Options that can change without replacing the connection. */
export interface DeviceStreamLiveOptions {
  /** Applied on the next connection attempt. */
  openUrl?: string;
  axPollIntervalMs?: number;
  axMaxBackoffMs?: number;
  androidElementTreeOptions?: AndroidElementTreeOptions;
  /** Retry dropped sessions automatically. Defaults to true; false requires a manual reconnect. */
  autoReconnect?: boolean;
  jitterBufferTargetMs?: number | null;
  microphoneEnabled?: boolean;
  inspectMode?: boolean | 'hover-only';
  onStateChange?: (state: DeviceStreamState) => void;
  onConnectionStateChange?: (state: RemoteControlConnectionState) => void;
  onTerminated?: () => void;
  onPlaybackStats?: (stats: PlaybackStats | null) => void;
  onTrace?: (message: Record<string, unknown>) => void;
  onAxSnapshotChange?: (snapshot: AxSnapshot | null) => void;
  onAxStatusChange?: (status: AxStatus, error?: string) => void;
  onCameraDemandChange?: (active: boolean, granted?: boolean, camera?: CameraCaptureInfo) => void;
  onCameraStats?: (stats: CameraStreamStats | null) => void;
  onMicrophoneStateChange?: (state: MicrophoneState) => void;
  /**
   * The guest copied or cut this text. `RemoteControl` puts it on the viewer's clipboard. An
   * instance that does not report its clipboard never calls it.
   */
  onClipboardChange?: (text: string) => void;
  /**
   * The guest's pointer took this shape, given as a value for CSS `cursor`, or null once the stream
   * ends. `RemoteControl` shows it over the stream. An instance that does not report its pointer never
   * calls it.
   */
  onCursorChange?: (cursor: string | null) => void;
  /**
   * False asks the device to send its speaker output, which
   * elements passed to `attachAudio` play in sync with the screen. Defaults to
   * true, so a stream nobody listens to carries no sound. Muting those
   * elements stays with the caller, because only a user gesture lets a
   * browser play sound.
   */
  speakerMuted?: boolean;
  /** The browser refused unmuted speaker audio, so an attached audio element went muted. */
  onSpeakerBlocked?: () => void;
}

export type DeviceStreamOptions = DeviceStreamLiveOptions & {
  /** Disable device input and outbound media. Enforce access with a server-issued watch token. */
  watchOnly?: boolean;
  sessionId?: string;
  /** Required with proxy transports; direct instance URLs can supply the platform implicitly. */
  platform?: DevicePlatform;
  deviceModel?: 'iphone-duo';
} & (
    | { url: string; token: string; transport?: never }
    | { transport: DeviceStreamTransport; platform: DevicePlatform; url?: never; token?: never }
  );
