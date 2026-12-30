import MacosInstall from './install';
import { stubRunMacosCommand } from '../../lib/macos-command-stub';

function setup(args: Record<string, unknown>, flags: Record<string, unknown>) {
  const client = {
    installApp: jest.fn().mockResolvedValue({ bundleId: 'com.example.hello' }),
  };
  const list = jest
    .fn()
    .mockResolvedValue([
      { name: 'preview/pr-1-macos', signedDownloadUrl: 'https://storage.example/hello.tar.gz', md5: 'abc' },
    ]);
  const outputResult = jest.fn();
  const command = Object.assign(Object.create(MacosInstall.prototype), {
    parse: async () => ({ args, flags }),
    setParsedFlags: jest.fn(),
    withAuth: async (run: () => Promise<void>) => run(),
    runMacosCommand: stubRunMacosCommand(client),
    outputResult,
    info: jest.fn(),
    error: (message: string) => {
      throw new Error(message);
    },
  }) as { run(): Promise<void> };
  Object.defineProperty(command, 'client', { value: { assets: { list } } });
  return { command, client, list, outputResult };
}

test('installs a named asset from its signed URL, so the instance needs no read grant', async () => {
  const { command, client, list, outputResult } = setup(
    {},
    { 'asset-name': 'preview/pr-1-macos', 'launch-mode': 'RelaunchIfRunning' },
  );
  await command.run();
  expect(list).toHaveBeenCalledWith(
    expect.objectContaining({ nameFilter: 'preview/pr-1-macos', includeDownloadUrl: true }),
  );
  expect(client.installApp).toHaveBeenCalledWith('https://storage.example/hello.tar.gz', {
    md5: 'abc',
    launchMode: 'RelaunchIfRunning',
  });
  expect(outputResult).toHaveBeenCalledWith({ bundleId: 'com.example.hello' }, 'Installed com.example.hello');
});

test('installs from a URL as given', async () => {
  const { command, client } = setup({ path_or_url: 'https://example.com/Hello.app.zip' }, {});
  await command.run();
  expect(client.installApp).toHaveBeenCalledWith('https://example.com/Hello.app.zip', {});
});

test('refuses both a path and an asset name', async () => {
  const { command } = setup({ path_or_url: './Hello.app' }, { 'asset-name': 'x' });
  await expect(command.run()).rejects.toThrow('not both');
});
