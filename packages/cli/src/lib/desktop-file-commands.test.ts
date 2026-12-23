import path from 'path';
import type { DesktopPlatform } from './desktop-platform';
import {
  desktopDeleteFileCommand,
  desktopLsCommand,
  desktopPullCommand,
  desktopPushFileCommand,
} from './desktop-file-commands';
import { desktopSyncCommand } from './desktop-sync-command';

type Command = { run(): Promise<void> };

function setup(
  platform: DesktopPlatform,
  Cmd: { prototype: Command },
  args: Record<string, unknown>,
  flags = {},
) {
  const client = {
    pushFile: jest.fn(async (_local: string, remote: string) => `C:\\Users\\limrun\\${remote}`),
    pull: jest.fn().mockResolvedValue({ path: '/tmp/out/app.log', isDirectory: false }),
    listFiles: jest.fn().mockResolvedValue([{ name: 'app', path: 'C:\\work\\app', isDirectory: true }]),
    deleteFile: jest.fn().mockResolvedValue(undefined),
    sync: jest.fn().mockResolvedValue({ destination: 'C:\\work\\app', filesSent: 1 }),
    disconnect: jest.fn(),
  };
  const resolveMacosClient = jest.fn(async () => ({ id: 'macos_test', client }));
  const resolveWindowsClient = jest.fn(async () => ({ id: 'windows_test', client }));
  const command = Object.assign(Object.create(Cmd.prototype), {
    parse: async () => ({ args, flags }),
    setParsedFlags: jest.fn(),
    withAuth: async (run: () => Promise<void>) => run(),
    resolveMacosClient,
    resolveWindowsClient,
    outputResult: jest.fn(),
    outputJson: jest.fn(),
    outputTable: jest.fn(),
    info: jest.fn(),
    output: jest.fn(),
  });
  return { command, client, resolve: platform === 'macos' ? resolveMacosClient : resolveWindowsClient };
}

describe.each<DesktopPlatform>(['macos', 'windows'])('lim %s file commands', (platform) => {
  // A guest path goes to the instance as given: the guest reads it in its own flavor.
  const guestPath = platform === 'macos' ? 'Logs/app.log' : 'C:\\work\\Logs\\app.log';

  test('push-file uploads the local file to the guest path on the platform instance', async () => {
    const { command, client, resolve } = setup(
      platform,
      desktopPushFileCommand(platform),
      { path: 'fixture.db', destination: guestPath },
      { id: `${platform}_x` },
    );
    await command.run();
    expect(resolve).toHaveBeenCalledWith(`${platform}_x`);
    expect(client.pushFile).toHaveBeenCalledWith(path.resolve('fixture.db'), guestPath);
    expect(client.disconnect).toHaveBeenCalled();
  });

  test('pull, ls and delete-file pass the guest path through', async () => {
    const pull = setup(platform, desktopPullCommand(platform), { remote: guestPath, path: './out/' });
    await pull.command.run();
    expect(pull.client.pull).toHaveBeenCalledWith(guestPath, './out/');
    expect(pull.command.outputResult).toHaveBeenCalledWith(
      { localPath: '/tmp/out/app.log', isDirectory: false },
      '/tmp/out/app.log',
    );

    const ls = setup(platform, desktopLsCommand(platform), { path: guestPath }, { json: true });
    await ls.command.run();
    expect(ls.client.listFiles).toHaveBeenCalledWith(guestPath);
    expect(ls.command.outputJson).toHaveBeenCalledWith([
      { name: 'app', path: 'C:\\work\\app', isDirectory: true },
    ]);

    const del = setup(platform, desktopDeleteFileCommand(platform), { path: guestPath });
    await del.command.run();
    expect(del.client.deleteFile).toHaveBeenCalledWith(guestPath);
  });

  test('sync sends the local folder to the destination and reports where it went', async () => {
    const { command, client } = setup(
      platform,
      desktopSyncCommand(platform),
      { path: 'app' },
      { destination: guestPath, watch: false },
    );
    await command.run();
    expect(client.sync).toHaveBeenCalledWith(
      path.resolve('app'),
      expect.objectContaining({ watch: false, destination: guestPath }),
    );
    expect(command.outputResult).toHaveBeenCalledWith(
      { destination: 'C:\\work\\app', filesSent: 1 },
      'Synced to C:\\work\\app',
    );
  });
});
