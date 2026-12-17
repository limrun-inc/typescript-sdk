import ChromeRecordings from './recordings';

test("lim chrome recordings lists the Chrome instance's persisted recordings", async () => {
  const artifact = {
    id: 'art_1',
    kind: 'recording',
    createdAt: '2026-12-17T10:00:00Z',
    expiresAt: '2026-12-20T10:00:00Z',
    sizeBytes: 1024,
    downloadUrl: 'https://storage.example/art_1',
  };
  const listRecordings = jest.fn().mockResolvedValue([artifact]);
  const outputJson = jest.fn();
  const command = Object.assign(Object.create(ChromeRecordings.prototype), {
    parse: async () => ({ args: {}, flags: { json: true, id: 'chrome_test' } }),
    setParsedFlags: jest.fn(),
    withAuth: async (run: () => Promise<void>) => run(),
    resolveChromeTarget: (id: string) => ({ id }),
    outputJson,
  });
  Object.defineProperty(command, 'client', {
    value: { chromeInstances: { listRecordings }, windowsInstances: {}, macosInstances: {} },
  });
  await command.run();
  expect(listRecordings).toHaveBeenCalledWith('chrome_test');
  expect(outputJson).toHaveBeenCalledWith([artifact]);
});
