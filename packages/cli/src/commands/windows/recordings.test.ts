import WindowsRecordings from './recordings';

test("lim windows recordings lists the Windows instance's persisted recordings", async () => {
  const artifact = {
    id: 'art_1',
    kind: 'recording',
    createdAt: '2026-12-16T10:00:00Z',
    expiresAt: '2026-12-19T10:00:00Z',
    sizeBytes: 1024,
    downloadUrl: 'https://storage.example/art_1',
  };
  const listRecordings = jest.fn().mockResolvedValue([artifact]);
  const outputJson = jest.fn();
  const command = Object.assign(Object.create(WindowsRecordings.prototype), {
    parse: async () => ({ args: {}, flags: { json: true, id: 'windows_test' } }),
    setParsedFlags: jest.fn(),
    withAuth: async (run: () => Promise<void>) => run(),
    resolveWindowsTarget: (id: string) => ({ id }),
    outputJson,
  });
  Object.defineProperty(command, 'client', { value: { windowsInstances: { listRecordings } } });
  await command.run();
  expect(listRecordings).toHaveBeenCalledWith('windows_test');
  expect(outputJson).toHaveBeenCalledWith([artifact]);
});
