import type { BatterySample, PerformanceSample } from '@limrun/api';
import { formatMilliamps, formatParts, summarizeBattery } from './battery';
import { formatBinaryBytes } from './bytes';
import { formatDurationMs } from './duration';
import {
  formatFrames,
  formatPercent,
  formatThreads,
  latestPerApp,
  samplesInWindow,
  sumFrames,
  summarize,
} from './performance';

// What `lim ios perf`, `lim android perf` and `lim macos perf` share: each instance samples every
// app once a second, keeps ten minutes of history and replays it when a stream opens.

// The instance replays its history in one burst when the stream opens, says when the replay
// ends, then sends each app's sample once a second. Runtimes that predate that signal end the
// burst with a pause instead. Live samples arrive once a second, so the pause must stay shorter
// than that, or a running app would keep the history read open forever.
const REPLAY_GAP_MS = 700;
// With no sample by then, no app is running.
const NO_SAMPLES_MS = 5_000;
// A sample at most this old is current: --follow prints it even inside the replay, and an app
// whose newest sample is older has stopped.
const CURRENT_MS = 5_000;
// The instance keeps this much history.
export const HISTORY_SECONDS = 600;
export const HISTORY = `${HISTORY_SECONDS / 60}m`;

function formatRate(bytesPerSecond: number | undefined): string {
  return bytesPerSecond === undefined ? '-' : `${formatBinaryBytes(bytesPerSecond)}/s`;
}

/** The bundle ID, noting a test runner and an app that stopped reporting `ageMs` ago. */
function appLabel(app: { bundleId: string; testRunner?: boolean }, ageMs = 0): string {
  const notes = [
    app.testRunner && 'test runner',
    ageMs > CURRENT_MS && `stopped ${formatDurationMs(Math.round(ageMs / 1000) * 1000)} ago`,
  ].filter(Boolean);
  return notes.length > 0 ? `${app.bundleId} (${notes.join(', ')})` : app.bundleId;
}

/** Opens a stream of samples and returns the function that closes it. */
type OpenSampleStream<T> = (handlers: {
  onSample: (sample: T) => void;
  onReplayed: () => void;
  onError: (error: Error) => void;
}) => () => void;

/** Opens a performance stream and returns the function that closes it. */
export type OpenPerformanceStream = OpenSampleStream<PerformanceSample>;

/** Opens a battery estimate stream and returns the function that closes it. */
export type OpenBatteryStream = OpenSampleStream<BatterySample>;

/** Where a report prints: the command's output methods. */
export interface PerformanceOutput {
  outputJson(value: unknown): void;
  outputEvent(value: unknown): void;
  outputTable(headers: string[], rows: string[][]): void;
  info(message: string): void;
}

/** Where a battery report prints; its figures are the command's answer, so they go to `output`. */
export interface BatteryOutput extends PerformanceOutput {
  output(message: string): void;
}

/**
 * Prints the apps' latest samples, or a summary of the last `windowSeconds`, from the history the
 * instance replays, as `perf` does without --follow.
 */
export async function reportPerformance(
  open: OpenPerformanceStream,
  out: PerformanceOutput,
  options: {
    app: string | undefined;
    windowSeconds: number | undefined;
    since: string | undefined;
    json: boolean;
    /** Which apps the instance measures, said when none reported. */
    measured: string;
  },
): Promise<void> {
  const window = samplesInWindow(
    await readHistory(open),
    (options.windowSeconds ?? HISTORY_SECONDS) * 1000,
    options.app,
  );
  if (window.length === 0 && !options.json) {
    const span = options.since ?? HISTORY;
    out.info(
      options.app ?
        `${options.app} reported no performance in the last ${span}. ${options.measured}`
      : `No app reported performance in the last ${span}. ${options.measured}`,
    );
    return;
  }
  if (options.windowSeconds === undefined) {
    printLatest(out, latestPerApp(window), options.json);
  } else {
    printSummary(out, window, options.json);
  }
}

/** Reads the history the instance replays on connect, then closes the stream. */
function readHistory<T>(open: OpenSampleStream<T>): Promise<T[]> {
  const samples: T[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stop = () => {};
  return new Promise<T[]>((resolve, reject) => {
    const finish = () => resolve(samples);
    timer = setTimeout(finish, NO_SAMPLES_MS);
    stop = open({
      onSample: (sample) => {
        samples.push(sample);
        clearTimeout(timer);
        timer = setTimeout(finish, REPLAY_GAP_MS);
      },
      onReplayed: finish,
      onError: reject,
    });
  }).finally(() => {
    clearTimeout(timer);
    stop();
  });
}

function printLatest(out: PerformanceOutput, latest: PerformanceSample[], json: boolean): void {
  if (json) {
    out.outputJson(latest);
    return;
  }
  const now = Date.now();
  // Only Android counts frames, so the column appears only when a sample has them.
  const frames = latest.some((sample) => sample.framesRendered !== undefined);
  out.outputTable(
    [
      'App',
      'CPU',
      'Memory',
      'Peak',
      'Threads',
      ...(frames ? ['Janky frames'] : []),
      'Disk read',
      'Disk write',
      'Busiest threads',
    ],
    latest.map((sample) => [
      appLabel(sample, now - sample.ts),
      formatPercent(sample.cpuPercent),
      formatBinaryBytes(sample.footprintBytes),
      formatBinaryBytes(sample.peakFootprintBytes),
      String(sample.threadCount),
      ...(frames ? [formatFrames(sumFrames([sample]))] : []),
      formatRate(sample.diskReadBytesPerSecond),
      formatRate(sample.diskWriteBytesPerSecond),
      formatThreads(sample.topThreads),
    ]),
  );
}

function printSummary(out: PerformanceOutput, window: PerformanceSample[], json: boolean): void {
  const summaries = summarize(window);
  if (json) {
    out.outputJson(summaries);
    return;
  }
  const frames = summaries.some((summary) => summary.frames);
  out.outputTable(
    [
      'App',
      'Samples',
      'Avg CPU',
      'Max CPU',
      'Memory',
      'Max memory',
      'Threads',
      ...(frames ? ['Janky frames'] : []),
    ],
    summaries.map((summary) => [
      appLabel(summary),
      String(summary.series.length),
      formatPercent(summary.cpuPercent?.average),
      formatPercent(summary.cpuPercent?.max),
      formatBinaryBytes(summary.footprintBytes),
      formatBinaryBytes(summary.maxFootprintBytes),
      String(summary.threadCount),
      ...(frames ? [formatFrames(summary.frames)] : []),
    ]),
  );
}

/**
 * Prints each new sample until interrupted. The replayed history is skipped, except samples
 * current enough to show the apps' present state.
 */
export async function followPerformance(
  open: OpenPerformanceStream,
  out: PerformanceOutput,
  app: string | undefined,
  json: boolean,
): Promise<void> {
  await follow(open, (sample) => {
    if (app && sample.bundleId !== app) return;
    printSample(out, sample, json);
  });
}

/** Hands each new sample to `onSample` until interrupted, skipping replayed history that is not current. */
async function follow<T extends { ts: number }>(
  open: OpenSampleStream<T>,
  onSample: (sample: T) => void,
): Promise<void> {
  let replayed = false;
  let gap: ReturnType<typeof setTimeout> | undefined;
  let interrupted = () => {};
  let stop = () => {};
  // Keeps the process waiting for Ctrl+C while the stream reconnects.
  const keepAlive = setInterval(() => {}, 1 << 30);
  try {
    await new Promise<void>((resolve, reject) => {
      interrupted = () => resolve();
      process.once('SIGINT', interrupted);
      process.once('SIGTERM', interrupted);
      stop = open({
        onSample: (sample) => {
          if (!replayed) {
            clearTimeout(gap);
            gap = setTimeout(() => (replayed = true), REPLAY_GAP_MS);
            if (Date.now() - sample.ts > CURRENT_MS) return;
          }
          onSample(sample);
        },
        onReplayed: () => {
          replayed = true;
          clearTimeout(gap);
        },
        onError: reject,
      });
    });
  } finally {
    process.off('SIGINT', interrupted);
    process.off('SIGTERM', interrupted);
    clearTimeout(gap);
    clearInterval(keepAlive);
    stop();
  }
}

function printSample(out: PerformanceOutput, sample: PerformanceSample, json: boolean): void {
  if (json) {
    out.outputEvent(sample);
    return;
  }
  const frames = sumFrames([sample]);
  const time = new Date(sample.ts).toTimeString().slice(0, 8);
  process.stdout.write(
    `${time} ${sample.bundleId} cpu ${formatPercent(sample.cpuPercent)} ` +
      `mem ${formatBinaryBytes(sample.footprintBytes)} peak ${formatBinaryBytes(
        sample.peakFootprintBytes,
      )} ` +
      `threads ${sample.threadCount} ${frames ? `janky ${formatFrames(frames)} ` : ''}busiest ${formatThreads(
        sample.topThreads,
        2,
      )}\n`,
  );
}

/**
 * Prints the estimated battery use over the last `windowSeconds`, or over all the history the
 * instance replays, as `perf --battery` does without --follow.
 */
export async function reportBattery(
  open: OpenBatteryStream,
  out: BatteryOutput,
  options: { windowSeconds: number | undefined; since: string | undefined; json: boolean },
): Promise<void> {
  const report = summarizeBattery(await readHistory(open), (options.windowSeconds ?? HISTORY_SECONDS) * 1000);
  if (options.json) {
    out.outputJson(report ?? null);
    return;
  }
  if (!report) {
    out.info(`No battery estimate in the last ${options.since ?? HISTORY}.`);
    return;
  }
  const phone = `${report.device} (${report.capacityMilliampHours} mAh)`;
  const duration = (seconds: number) => formatDurationMs(seconds * 1000);
  out.output(`Battery estimate for a ${phone}`);
  out.output(
    `Last ${duration(report.seconds)}: ${report.usedMilliampHours.toFixed(1)} mAh used, ` +
      `${report.usedPercent.toFixed(2)}% of the battery. Average draw ${formatMilliamps(
        report.drawMilliamps,
      )}, ` +
      `${report.percentPerHour.toFixed(1)}% per hour.`,
  );
  if (report.onChargerSeconds) {
    out.output(`Left out ${duration(report.onChargerSeconds)} on a charger, which uses no battery.`);
  }
  out.output(
    `Since it started ${duration(report.sinceStart.seconds)} ago: ` +
      `${report.sinceStart.usedMilliampHours.toFixed(1)} mAh, ${report.sinceStart.usedPercent.toFixed(2)}%.`,
  );
  if (report.cpuOverloadPercent !== undefined) {
    out.output(
      `The app asked for more CPU than a ${report.device} has: at the peak, ` +
        `${report.cpuOverloadPercent.toFixed(0)}% of the work would not have fit, so the phone would lag.`,
    );
  }
  if (report.parts['cpu'] === undefined) {
    out.output("CPU is not part of this estimate: the speed of this instance's host is not measured yet.");
  }
  out.outputTable(
    ['Part', 'Average', 'Share'],
    Object.entries(report.parts).map(([part, milliamps]) => [
      part,
      formatMilliamps(milliamps),
      formatPercent((milliamps / report.drawMilliamps) * 100),
    ]),
  );
}

/** Prints each new battery sample until interrupted. */
export async function followBattery(
  open: OpenBatteryStream,
  out: BatteryOutput,
  json: boolean,
): Promise<void> {
  await follow(open, (sample) => {
    if (json) {
      out.outputEvent(sample);
      return;
    }
    const time = new Date(sample.ts).toTimeString().slice(0, 8);
    process.stdout.write(
      `${time} ${sample.onCharger ? 'on charger' : formatMilliamps(sample.drawMilliamps)} ` +
        `used ${sample.usedMilliampHours.toFixed(1)} mAh (${sample.usedPercent.toFixed(2)}%) ${formatParts(
          sample.parts,
        )}\n`,
    );
  });
}
