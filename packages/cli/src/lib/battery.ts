import type { BatterySample } from '@limrun/api';

/** An instance's estimated battery use over a span of samples, as `lim android perf --battery` reports it. */
export type BatteryReport = {
  /** The reference phone whose power figures price the estimate. */
  device: string;
  capacityMilliampHours: number;
  /** How long the samples cover off a charger. */
  seconds: number;
  /** Time the samples spent on a charger, which uses no battery and is left out of the averages; absent when none. */
  onChargerSeconds?: number;
  usedMilliampHours: number;
  usedPercent: number;
  /** Average current over those seconds. */
  drawMilliamps: number;
  /** The share of the battery one hour at that draw uses. */
  percentPerHour: number;
  /** Each part's average draw in milliamps, highest first. */
  parts: Record<string, number>;
  /** The highest share of CPU work the phone could not have kept up with; absent when it always kept up. */
  cpuOverloadPercent?: number;
  /** Totals since the estimate started, which can reach back further than the samples. */
  sinceStart: { seconds: number; usedMilliampHours: number; usedPercent: number };
};

function round(value: number, digits: number): number {
  const scale = 10 ** digits;
  return Math.round(value * scale) / scale;
}

/**
 * Summarizes the samples taken in the last `windowMs` before `now`; `samples` are oldest first.
 * Returns undefined when none fall in the window.
 */
export function summarizeBattery(
  samples: BatterySample[],
  windowMs: number,
  now = Date.now(),
): BatteryReport | undefined {
  let seconds = 0;
  let onChargerSeconds = 0;
  let milliampSeconds = 0;
  let cpuOverloadPercent: number | undefined;
  const partMilliampSeconds = new Map<string, number>();
  let latest: BatterySample | undefined;
  samples.forEach((sample, index) => {
    if (sample.ts <= now - windowMs) return;
    // A sample covers the time since the one before it; the estimate's first covers the time since
    // it started. The sample before the oldest one kept is gone, so that one counts as a second.
    const previous = samples[index - 1];
    const since =
      previous ? previous.ts
      : sample.ts - sample.startedAt < 5000 ? sample.startedAt
      : sample.ts - 1000;
    const covered = Math.max(0, sample.ts - since) / 1000;
    latest = sample;
    if (sample.onCharger) {
      onChargerSeconds += covered;
      return;
    }
    seconds += covered;
    milliampSeconds += sample.drawMilliamps * covered;
    for (const [part, milliamps] of Object.entries(sample.parts)) {
      partMilliampSeconds.set(part, (partMilliampSeconds.get(part) ?? 0) + milliamps * covered);
    }
    if (sample.cpuOverloadPercent !== undefined) {
      cpuOverloadPercent = Math.max(cpuOverloadPercent ?? 0, sample.cpuOverloadPercent);
    }
  });
  const last = latest as BatterySample | undefined;
  if (!last || seconds + onChargerSeconds <= 0) return undefined;
  const usedMilliampHours = milliampSeconds / 3600;
  const drawMilliamps = seconds > 0 ? milliampSeconds / seconds : 0;
  const parts = [...partMilliampSeconds.entries()]
    .map(([part, total]) => [part, round(total / seconds, 1)] as const)
    .filter(([, milliamps]) => milliamps > 0)
    .sort((a, b) => b[1] - a[1]);
  return {
    device: last.device,
    capacityMilliampHours: last.capacityMilliampHours,
    seconds: Math.round(seconds),
    ...(onChargerSeconds > 0 && { onChargerSeconds: Math.round(onChargerSeconds) }),
    usedMilliampHours: round(usedMilliampHours, 3),
    usedPercent: round((usedMilliampHours / last.capacityMilliampHours) * 100, 3),
    drawMilliamps: round(drawMilliamps, 1),
    percentPerHour: round((drawMilliamps / last.capacityMilliampHours) * 100, 1),
    parts: Object.fromEntries(parts),
    ...(cpuOverloadPercent !== undefined && { cpuOverloadPercent }),
    sinceStart: {
      seconds: Math.round((last.ts - last.startedAt) / 1000),
      usedMilliampHours: last.usedMilliampHours,
      usedPercent: last.usedPercent,
    },
  };
}

export function formatMilliamps(value: number): string {
  return `${value >= 100 ? Math.round(value) : value.toFixed(1)} mA`;
}

/** "screen 360 mA, idle 48.9 mA, cpu 12.1 mA", highest first. */
export function formatParts(parts: Record<string, number>, limit = 4): string {
  return Object.entries(parts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([part, milliamps]) => `${part} ${formatMilliamps(milliamps)}`)
    .join(', ');
}
