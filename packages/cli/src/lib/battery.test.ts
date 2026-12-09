import type { BatterySample } from '@limrun/api';
import { formatParts, summarizeBattery } from './battery';

const STARTED_AT = 1_000_000;

/** A sample `second` seconds into an estimate that drew 360 mA every second before it. */
function sample(
  second: number,
  parts: Record<string, number>,
  overrides: Partial<BatterySample> = {},
): BatterySample {
  const drawMilliamps = Object.values(parts).reduce((sum, value) => sum + value, 0);
  const usedMilliampHours = ((second - 1) * 360 + drawMilliamps) / 3600;
  return {
    ts: STARTED_AT + second * 1000,
    startedAt: STARTED_AT,
    device: 'Pixel 7',
    capacityMilliampHours: 4356,
    drawMilliamps,
    usedMilliampHours,
    usedPercent: (usedMilliampHours / 4356) * 100,
    parts,
    apps: [],
    ...overrides,
  };
}

describe('battery estimate', () => {
  const steady = { screen: 311.1, idle: 48.9 };

  it('sums what the samples in the window used', () => {
    const samples = Array.from({ length: 120 }, (_, i) => sample(i + 1, steady));
    const report = summarizeBattery(samples, 60_000, STARTED_AT + 120_000)!;
    expect(report).toMatchObject({
      device: 'Pixel 7',
      capacityMilliampHours: 4356,
      seconds: 60,
      // A minute at 360 mA.
      usedMilliampHours: 6,
      usedPercent: 0.138,
      drawMilliamps: 360,
      percentPerHour: 8.3,
      parts: { screen: 311.1, idle: 48.9 },
    });
    expect(report.cpuOverloadPercent).toBeUndefined();
    // The totals since the start come from the instance and reach past the window.
    expect(report.sinceStart).toEqual({
      seconds: 120,
      usedMilliampHours: 12,
      usedPercent: samples[119]!.usedPercent,
    });
  });

  it('counts the first sample from the start of the estimate', () => {
    const report = summarizeBattery([sample(2, steady)], 600_000, STARTED_AT + 2000)!;
    expect(report.seconds).toBe(2);
    expect(report.usedMilliampHours).toBe(0.2);
  });

  it('weights each sample by the time it covers', () => {
    // The instance skipped two ticks, so the last sample covers three seconds.
    const samples = [
      sample(1, steady),
      sample(2, steady),
      sample(5, { screen: 311.1, idle: 48.9, cpu: 240 }),
    ];
    const report = summarizeBattery(samples, 600_000, STARTED_AT + 5000)!;
    expect(report.seconds).toBe(5);
    expect(report.parts).toEqual({ screen: 311.1, cpu: 144, idle: 48.9 });
    expect(report.drawMilliamps).toBe(504);
  });

  it('reports the highest CPU overload in the window', () => {
    const samples = [
      sample(1, steady, { cpuOverloadPercent: 12.5 }),
      sample(2, steady, { cpuOverloadPercent: 39.8 }),
      sample(3, steady),
    ];
    expect(summarizeBattery(samples, 600_000, STARTED_AT + 3000)!.cpuOverloadPercent).toBe(39.8);
  });

  it('reports nothing when no sample falls in the window', () => {
    expect(summarizeBattery([sample(1, steady)], 60_000, STARTED_AT + 3_600_000)).toBeUndefined();
    expect(summarizeBattery([], 60_000)).toBeUndefined();
  });

  it('lists the parts that draw the most', () => {
    expect(formatParts({ idle: 48.9, cpu: 212.5, screen: 360, audio: 75, wifi: 3.2 }, 3)).toBe(
      'screen 360 mA, cpu 213 mA, audio 75.0 mA',
    );
  });

  it('leaves time on a charger out of the averages', () => {
    const samples = [
      sample(1, steady),
      sample(2, {}, { onCharger: true, drawMilliamps: 0 }),
      sample(3, {}, { onCharger: true, drawMilliamps: 0 }),
      sample(4, steady),
    ];
    const report = summarizeBattery(samples, 60_000, STARTED_AT + 4000)!;

    expect(report.seconds).toBe(2);
    expect(report.onChargerSeconds).toBe(2);
    expect(report.drawMilliamps).toBe(360);
    expect(report.usedMilliampHours).toBe(0.2);
  });
});
