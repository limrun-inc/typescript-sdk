import WindowsInstall from './install';

function setup(url: string) {
  const client = { installApp: jest.fn().mockResolvedValue({ bundleId: 'C:\\Program Files\\App\\app.exe' }) };
  const resolveWindowsClient = jest.fn(async () => ({ id: 'windows_test', client }));
  const command = Object.assign(Object.create(WindowsInstall.prototype), {
    parse: async () => ({ args: { url }, flags: {} }),
    setParsedFlags: jest.fn(),
    withAuth: async (run: () => Promise<void>) => run(),
    resolveWindowsClient,
    outputResult: jest.fn(),
    error: (message: string) => {
      throw new Error(message);
    },
  }) as { run(): Promise<void> };
  return { command, client, resolveWindowsClient };
}

test('installs from an installer URL', async () => {
  const { command, client } = setup('https://example.com/App.msi');
  await command.run();
  expect(client.installApp).toHaveBeenCalledWith('https://example.com/App.msi', {});
});

test.each(['./App.msi', 'C:\\Downloads\\App.exe', 'preview/my-app/windows'])(
  'refuses %s, which is not a URL, before reaching the instance',
  async (source) => {
    const { command, resolveWindowsClient } = setup(source);
    await expect(command.run()).rejects.toThrow(/do not install local files or assets/);
    expect(resolveWindowsClient).not.toHaveBeenCalled();
  },
);
