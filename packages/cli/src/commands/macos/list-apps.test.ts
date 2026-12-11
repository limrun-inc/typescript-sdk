import MacosListApps from './list-apps';
import { stubRunMacosCommand } from '../../lib/macos-command-stub';

const apps = [
  { bundleId: 'com.apple.TextEdit', name: 'TextEdit', installType: 'system', pid: 7, icon: 'aWNvbg==' },
  { bundleId: 'com.example.app', name: 'Example', installType: 'user', installedAt: 1 },
];

function setup(flags: Record<string, unknown>) {
  const client = { listApps: jest.fn().mockResolvedValue(apps) };
  const runMacosCommand = stubRunMacosCommand(client);
  const outputJson = jest.fn();
  const outputTable = jest.fn();
  const command = Object.assign(Object.create(MacosListApps.prototype), {
    parse: async () => ({ args: {}, flags }),
    setParsedFlags: jest.fn(),
    withAuth: async (run: () => Promise<void>) => run(),
    runMacosCommand,
    outputJson,
    outputTable,
  }) as { run(): Promise<void> };
  return { command, runMacosCommand, outputJson, outputTable };
}

test('lists apps as a table, with a pid only for running ones', async () => {
  const { command, runMacosCommand, outputTable } = setup({ id: 'macos_1' });
  await command.run();
  expect(runMacosCommand.mock.calls[0][0]).toBe('macos_1');
  expect(outputTable).toHaveBeenCalledWith(
    ['Bundle ID', 'Name', 'Install Type', 'PID'],
    [
      ['com.apple.TextEdit', 'TextEdit', 'system', '7'],
      ['com.example.app', 'Example', 'user', ''],
    ],
  );
});

test("prints the instance's list as JSON", async () => {
  const { command, outputJson, outputTable } = setup({ json: true });
  await command.run();
  expect(outputJson).toHaveBeenCalledWith(apps);
  expect(outputTable).not.toHaveBeenCalled();
});
