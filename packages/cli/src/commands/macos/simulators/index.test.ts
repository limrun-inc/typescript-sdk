import MacosSimulators from './index';
import { stubRunMacosCommand } from '../../../lib/macos-command-stub';

const simulators = [
  {
    udid: '4A5191B7-68B2-465C-B194-A8CDFCCC7B45',
    name: 'iPhone 17 Pro',
    deviceType: 'com.apple.CoreSimulator.SimDeviceType.iPhone-17-Pro',
    runtime: 'com.apple.CoreSimulator.SimRuntime.iOS-27-2',
    state: 'booted',
    streamable: true,
  },
  {
    udid: '0B7C2D4E-1111-4222-8333-944455556666',
    name: 'iPad Air',
    deviceType: 'com.apple.CoreSimulator.SimDeviceType.iPad-Air-13-inch-M3',
    runtime: 'com.apple.CoreSimulator.SimRuntime.iOS-26-4-1',
    state: 'booting',
    streamable: true,
  },
];

function setup(flags: Record<string, unknown>, list: unknown[] = simulators) {
  const client = { listSimulators: jest.fn().mockResolvedValue(list) };
  const runMacosCommand = stubRunMacosCommand(client);
  const outputJson = jest.fn();
  const outputTable = jest.fn();
  const info = jest.fn();
  const command = Object.assign(Object.create(MacosSimulators.prototype), {
    parse: async () => ({ args: {}, flags }),
    setParsedFlags: jest.fn(),
    withAuth: async (run: () => Promise<void>) => run(),
    runMacosCommand,
    outputJson,
    outputTable,
    info,
  }) as { run(): Promise<void> };
  return { command, runMacosCommand, outputJson, outputTable, info };
}

test('lists simulators with readable runtimes', async () => {
  const { command, runMacosCommand, outputTable } = setup({ id: 'macos_1' });
  await command.run();
  expect(runMacosCommand.mock.calls[0][0]).toBe('macos_1');
  expect(outputTable).toHaveBeenCalledWith(
    ['UDID', 'Name', 'Runtime', 'State'],
    [
      ['4A5191B7-68B2-465C-B194-A8CDFCCC7B45', 'iPhone 17 Pro', 'iOS 27.2', 'booted'],
      ['0B7C2D4E-1111-4222-8333-944455556666', 'iPad Air', 'iOS 26.4.1', 'booting'],
    ],
  );
});

test("prints the instance's list as JSON", async () => {
  const { command, outputJson, outputTable } = setup({ json: true });
  await command.run();
  expect(outputJson).toHaveBeenCalledWith(simulators);
  expect(outputTable).not.toHaveBeenCalled();
});

test('says how to boot one when none runs', async () => {
  const { command, outputTable, info } = setup({}, []);
  await command.run();
  expect(outputTable).not.toHaveBeenCalled();
  expect(info.mock.calls[0][0]).toContain('xcrun simctl boot');
});
