import AndroidPerfCaptures from './perf-captures';

test('lists the performance captures of the resolved instance', async () => {
  const artifact = {
    id: 'perf-1',
    kind: 'performance',
    createdAt: '2026-12-01T10:00:00Z',
    expiresAt: '2026-12-04T10:00:00Z',
    sizeBytes: 2048,
    downloadUrl: 'https://storage.example/perf-1.jsonl',
  };
  const list = jest.fn().mockResolvedValue([artifact]);
  const outputJson = jest.fn();
  const command = Object.assign(Object.create(AndroidPerfCaptures.prototype), {
    parse: async () => ({ args: {}, flags: { json: true, id: 'android_test' } }),
    setParsedFlags: jest.fn(),
    withAuth: async (run: () => Promise<void>) => run(),
    resolveAndroidInstance: (id: string) => ({ id }),
    outputJson,
  });
  Object.defineProperty(command, 'client', {
    value: { androidInstances: { listPerformanceCaptures: list } },
  });

  await command.run();

  expect(list).toHaveBeenCalledWith('android_test');
  expect(outputJson).toHaveBeenCalledWith([artifact]);
});

test('lists the battery captures with --battery', async () => {
  const artifact = {
    id: 'batt-1',
    kind: 'battery',
    createdAt: '2026-12-01T10:00:00Z',
    expiresAt: '2026-12-04T10:00:00Z',
    sizeBytes: 4096,
    downloadUrl: 'https://storage.example/batt-1.jsonl',
  };
  const listBattery = jest.fn().mockResolvedValue([artifact]);
  const listPerformance = jest.fn();
  const outputJson = jest.fn();
  const command = Object.assign(Object.create(AndroidPerfCaptures.prototype), {
    parse: async () => ({ args: {}, flags: { json: true, id: 'android_test', battery: true } }),
    setParsedFlags: jest.fn(),
    withAuth: async (run: () => Promise<void>) => run(),
    resolveAndroidInstance: (id: string) => ({ id }),
    outputJson,
  });
  Object.defineProperty(command, 'client', {
    value: {
      androidInstances: { listBatteryCaptures: listBattery, listPerformanceCaptures: listPerformance },
    },
  });

  await command.run();

  expect(listBattery).toHaveBeenCalledWith('android_test');
  expect(listPerformance).not.toHaveBeenCalled();
  expect(outputJson).toHaveBeenCalledWith([artifact]);
});
