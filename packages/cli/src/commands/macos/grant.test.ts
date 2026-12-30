import MacosGrant from './grant';
import MacosRevoke from './revoke';
import { parseMacosPermissions } from '../../lib/macos-permission-command';

function setup(Cmd: { prototype: object }, argv: string[], results: unknown[]) {
  const client = { setPermissions: jest.fn().mockResolvedValue(results) };
  const outputResult = jest.fn();
  const warn = jest.fn();
  const error = jest.fn((message: string) => {
    throw new Error(message);
  });
  const command = Object.assign(Object.create(Cmd.prototype), {
    parse: async () => ({ args: { app: argv[0], permission: argv[1] }, argv, flags: {} }),
    setParsedFlags: jest.fn(),
    withAuth: async (run: () => Promise<void>) => run(),
    resolveMacosClient: jest.fn(async () => ({ id: 'macos_test', client })),
    outputResult,
    warn,
    error,
  }) as { run(): Promise<void> };
  return { command, client, outputResult, warn };
}

test('grants each permission to the app in one call', async () => {
  const results = [
    { permission: 'accessibility', app: 'Terminal', client: 'com.apple.Terminal', allowed: true },
    { permission: 'screenRecording', app: 'Terminal', client: 'com.apple.Terminal', allowed: true },
  ];
  const { command, client, outputResult } = setup(
    MacosGrant,
    ['Terminal', 'accessibility', 'screen-recording'],
    results,
  );
  await command.run();
  expect(client.setPermissions).toHaveBeenCalledWith([
    { permission: 'accessibility', app: 'Terminal', allowed: true },
    { permission: 'screenRecording', app: 'Terminal', allowed: true },
  ]);
  expect(outputResult).toHaveBeenCalledWith(
    results,
    'granted accessibility to Terminal (com.apple.Terminal)\ngranted screen-recording to Terminal (com.apple.Terminal)',
  );
});

test('warns before a change that restarts the app, and only then', async () => {
  const restarting = setup(MacosGrant, ['Terminal', 'accessibility', 'screen-recording'], []);
  await restarting.command.run();
  expect(restarting.warn).toHaveBeenCalledTimes(1);
  expect(restarting.warn).toHaveBeenCalledWith(
    expect.stringContaining('Changing screen-recording quits and reopens Terminal'),
  );

  const live = setup(MacosGrant, ['Terminal', 'accessibility', 'developer-tools'], []);
  await live.command.run();
  expect(live.warn).not.toHaveBeenCalled();
});

test('revokes with allowed false', async () => {
  const results = [
    { permission: 'fullDiskAccess', app: 'com.example.App', client: 'com.example.App', allowed: false },
  ];
  const { command, client, outputResult } = setup(
    MacosRevoke,
    ['com.example.App', 'full-disk-access'],
    results,
  );
  await command.run();
  expect(client.setPermissions).toHaveBeenCalledWith([
    { permission: 'fullDiskAccess', app: 'com.example.App', allowed: false },
  ]);
  expect(outputResult).toHaveBeenCalledWith(results, 'revoked full-disk-access from com.example.App');
});

test('rejects an unknown permission before connecting', async () => {
  const { command, client } = setup(MacosGrant, ['Terminal', 'accessibility', 'camera'], []);
  await expect(command.run()).rejects.toThrow('Unknown permission camera');
  expect(client.setPermissions).not.toHaveBeenCalled();
});

test('all expands to the seven permissions once each', () => {
  expect(parseMacosPermissions(['accessibility', 'all'])).toEqual([
    'accessibility',
    'screenRecording',
    'inputMonitoring',
    'postEvents',
    'fullDiskAccess',
    'developerTools',
    'remoteDesktop',
  ]);
});
