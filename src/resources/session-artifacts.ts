// Hand-written: the session-artifact list endpoint is not in the generated
// OpenAPI surface yet. Shared by the iOS and Android instance helpers.
// SessionLogLine, SessionEvent, PerformanceSample and BatterySample mirror
// pkg/artifacts/contract.go in the limrun repo; the runtimes emit the same JSON
// over live SSE and into the persisted JSONL artifacts.

/** The kind of a persisted session capture. */
export type SessionArtifactKind =
  | 'recording'
  | 'appLog'
  | 'eventLog'
  | 'networkLog'
  | 'performance'
  | 'battery';

/**
 * One persisted session capture of an instance: a video recording, an app log
 * capture, a coalesced event log, a HAR network log, app performance samples,
 * or an Android battery estimate. Returned by the director's
 * GET /v1/{ios,android}_instances/{id}/session_artifacts endpoint, optionally
 * narrowed with its kind query parameter.
 */
export interface SessionArtifact {
  id: string;

  kind: SessionArtifactKind;

  /** Bundle id (iOS) or package name (Android) for app log captures. */
  bundleId?: string;

  /** Destination tunnel that produced a networkLog artifact. */
  tunnelId?: string;

  /** Canonical selectors captured by a networkLog artifact. */
  selectors?: string[];

  startedAt?: string;

  stoppedAt?: string;

  /** When the artifact is deleted from storage. */
  expiresAt?: string;

  sizeBytes?: number;

  /**
   * Short-lived presigned GET URL for the raw artifact: MP4 for recordings,
   * JSONL for app logs, event logs and performance samples, HAR for network
   * logs.
   */
  downloadUrl: string;
}

/**
 * One captured app log line, delivered live by `streamAppLogCapture` and stored
 * one-per-line in `appLog` artifacts.
 */
export interface SessionLogLine {
  /**
   * Epoch milliseconds: logcat's own timestamp on Android, receipt time on
   * iOS, the browser's own timestamp on Chrome. Shares the clock of the
   * recording artifact's `startedAt`, so lines can be aligned with video
   * playback offsets.
   */
  ts: number;

  line: string;

  /** A Chrome console line's level: `log`, `info`, `warning`, `error` or `debug`. */
  level?: string;

  /**
   * What wrote a Chrome console line: `console` for a page's console calls, `exception` for an
   * uncaught error, or the browser's own source, such as `network` or `security`.
   */
  source?: string;

  /** The script or page a Chrome console line came from. */
  url?: string;
}

export type SessionEventType = 'tap' | 'drag' | 'scroll' | 'key' | 'text' | 'command';

/**
 * One coalesced user or agent action, delivered live by `streamEventCapture` and
 * stored one-per-line in `eventLog` artifacts. The runtime logs semantic
 * actions, never raw HID frames: a pointer sequence becomes one tap or drag,
 * scroll and keystroke bursts merge into one event, and typed text is never
 * included.
 */
export interface SessionEvent {
  /** The action's start in epoch milliseconds, same clock as SessionLogLine. */
  ts: number;

  type: SessionEventType;

  /** Touch point for tap, start point for drag, anchor for scroll. */
  x?: number;
  y?: number;

  /** Drag end point; for scroll they carry the burst's summed deltas instead. */
  toX?: number;
  toY?: number;

  /** Duration of the whole gesture or burst. */
  durationMs?: number;

  /** Number of merged actions in a scroll or text burst. */
  count?: number;

  /**
   * Short human-readable label, e.g. "launchApp com.example". Never carries
   * typed text or request payloads.
   */
  summary?: string;
}

/** One thread's share of an app's CPU in a {@link PerformanceSample}. */
export interface PerformanceThread {
  /** The thread's name, `main` for the main thread, or empty. */
  name: string;

  /** Share of one core; 100 is one fully busy core. */
  cpuPercent: number;
}

/**
 * One running app's resource use at one moment, the figures Xcode's debug
 * gauges show. iOS and Android instances sample every running app you
 * installed once a second, delivered live by `streamPerformance` and stored
 * one-per-line in `performance` artifacts by a performance capture. Rates
 * cover the second since the previous sample of the same process, so a
 * process's first sample has none. On Android only an app's main process is
 * sampled, the footprint is its anonymous and shared memory in RAM plus swap,
 * and the peak is the highest sampled footprint.
 */
export interface PerformanceSample {
  /** Epoch milliseconds, same clock as SessionLogLine. */
  ts: number;

  bundleId: string;

  /** Changes when the app relaunches. */
  pid: number;

  /** The process start in epoch milliseconds. */
  startedAt: number;

  /** Set for XCTest runners such as WebDriverAgent. */
  testRunner?: boolean;

  /** One fully busy core is 100, so a multithreaded app can exceed it. */
  cpuPercent?: number;

  /** Physical footprint, the figure Xcode's memory gauge and iOS's memory limit use. */
  footprintBytes: number;

  /** The highest footprint over the process lifetime. */
  peakFootprintBytes: number;

  threadCount: number;

  diskReadBytesPerSecond?: number;

  diskWriteBytesPerSecond?: number;

  /**
   * Up to five threads using at least 0.1% of a core, busiest first. They add
   * up to roughly, not exactly, the app's `cpuPercent`.
   */
  topThreads?: PerformanceThread[];

  /**
   * Frames the app drew since the last sample that carried this. Only Android samples have the
   * three frame figures, and only while the app is on screen. They count what Android's own
   * renderer draws, which is Views and Compose; Flutter and games draw their own frames, which
   * are not in it. An app that hangs answers late, so its next sample covers the hang.
   */
  framesRendered?: number;

  /** How many of those frames missed their deadline. */
  jankyFrames?: number;

  /** How long the slowest of those frames took. Absent when the app drew none. */
  slowestFrameMs?: number;
}

/**
 * An Android instance's estimated battery use over the second before `ts`, delivered live by
 * `streamBatteryEstimate` and saved one per line in a `battery` capture. An emulator draws no battery, so nothing is measured: the instance
 * prices the time each part was in use with the power figures of a reference phone, the way a
 * phone fills its own battery screen. Android's battery accounting prices the screen, camera,
 * audio and video. The instance estimates the CPU by running each thread's work as the phone's
 * scheduler would, Wi-Fi from the bytes moved, and GPS from its time in use.
 */
export interface BatterySample {
  /** Epoch milliseconds, same clock as SessionLogLine. */
  ts: number;

  /**
   * When the estimate started, in epoch milliseconds; the used figures count from it. In a saved
   * `battery` capture it is the capture's start instead, so the figures count from zero there.
   */
  startedAt: number;

  /** The reference phone, such as `Pixel 7`. */
  device: string;

  /** The reference phone's battery capacity. */
  capacityMilliampHours: number;

  /** Average current over the second, the sum of `parts`. */
  drawMilliamps: number;

  /** Charge used since `startedAt`. */
  usedMilliampHours: number;

  /** `usedMilliampHours` as a share of the capacity. */
  usedPercent: number;

  /**
   * Each part's draw in milliamps, such as `screen`, `cpu`, `wifi`, `camera`, `audio`, `video`,
   * `gps`, `wakelock` for the awake time apps keep a phone with its screen off from sleeping, and
   * `idle` for what the phone draws just by being on. Parts that drew nothing are left out, and
   * `cpu` is absent on a host whose CPU speed has not been measured.
   */
  parts: Record<string, number>;

  /**
   * The share of the second's CPU work the reference phone could not have done in that time, so
   * the phone would have fallen behind. Absent when the phone keeps up.
   */
  cpuOverloadPercent?: number;

  /**
   * True when the battery was on a charger, which a test can set with `dumpsys battery`. A phone on
   * its charger draws from the charger, so the second used no battery. Absent off the charger.
   */
  onCharger?: boolean;

  /**
   * Every app that has used battery since `startedAt`, the most used first. The baseline and the
   * system's own work are the device's, so the apps never add up to the whole.
   */
  apps: BatteryApp[];
}

/** One app's share of a {@link BatterySample}. Packages that share a UID share one entry. */
export interface BatteryApp {
  uid: number;

  packages: string[];

  /** Whether the app was on screen at the sample. */
  foreground: boolean;

  /** The app's average current over the second, the sum of `parts`. */
  drawMilliamps: number;

  /** Charge the app used since the estimate started. */
  usedMilliampHours: number;

  /** `usedMilliampHours` as a share of the capacity. */
  usedPercent: number;

  /** The part of `usedMilliampHours` the app used while it was not on screen. */
  backgroundMilliampHours: number;

  /** Each part's draw in milliamps, named as in {@link BatterySample.parts}, without `idle`. */
  parts: Record<string, number>;
}
