import MacosSimulatorsUse from './use';
import { stubRunMacosCommand } from '../../../lib/macos-command-stub';
import { setLastInstance } from '../../../lib/config';

jest.mock('../../../lib/config', () => ({ setLastInstance: jest.fn() }));

const apiUrl = 'https://eu.example.com/v1/macos_eu_1/api';
const booted = {
  udid: '4A5191B7-68B2-465C-B194-A8CDFCCC7B45',
  name: 'iPhone 17 Pro',
  deviceType: 'com.apple.CoreSimulator.SimDeviceType.iPhone-17-Pro',
  runtime: 'com.apple.CoreSimulator.SimRuntime.iOS-27-2',
  state: 'booted',
};
const booting = {
  ...booted,
  udid: '0B7C2D4E-1111-4222-8333-944455556666',
  name: 'iPhone SE',
  state: 'booting',
};

function setup(simulator: string, list: unknown[] = [booted, booting]) {
  const client = { listSimulators: jest.fn().mockResolvedValue(list) };
  const error = jest.fn((message: string) => {
    throw new Error(message);
  });
  const output = jest.fn();
  const command = Object.assign(Object.create(MacosSimulatorsUse.prototype), {
    parse: async () => ({ args: { simulator }, flags: { id: 'macos_eu_1' } }),
    setParsedFlags: jest.fn(),
    withAuth: async (run: () => Promise<void>) => run(),
    runMacosCommand: stubRunMacosCommand(client, 'macos_eu_1'),
    resolveMacosTarget: (id: string) => ({ id, type: 'macos' }),
    desktopConnection: jest.fn().mockResolvedValue({ apiUrl, token: 'mac-token' }),
    scopeSuffix: () => '',
    error,
    output,
    info: jest.fn(),
  }) as { run(): Promise<void> };
  Object.defineProperty(command, 'client', { value: { macosInstances: {} } });
  return { command, output };
}

beforeEach(() => jest.mocked(setLastInstance).mockClear());

test('pins a booted simulator, by UDID in any case, as the iOS target through the instance', async () => {
  const { command, output } = setup(booted.udid.toLowerCase());
  await command.run();
  expect(setLastInstance).toHaveBeenCalledWith(
    expect.objectContaining({
      type: 'ios',
      apiUrl: `${apiUrl}/simulators/${booted.udid}`,
      token: 'mac-token',
    }),
  );
  expect(output.mock.calls[0][0]).toContain('iPhone 17 Pro');
});

test('finds a simulator by name', async () => {
  const { command } = setup('iPhone 17 Pro');
  await command.run();
  expect(jest.mocked(setLastInstance).mock.calls[0]![0]).toMatchObject({
    apiUrl: `${apiUrl}/simulators/${booted.udid}`,
  });
});

test('refuses a simulator that is still booting', async () => {
  const { command } = setup(booting.udid);
  await expect(command.run()).rejects.toThrow('still booting');
  expect(setLastInstance).not.toHaveBeenCalled();
});

test('refuses a name two simulators share', async () => {
  const { command } = setup('iPhone 17 Pro', [booted, { ...booted, udid: booting.udid }]);
  await expect(command.run()).rejects.toThrow('Pass a UDID');
  expect(setLastInstance).not.toHaveBeenCalled();
});

test('refuses a simulator that is not running', async () => {
  const { command } = setup('iPhone 16');
  await expect(command.run()).rejects.toThrow('No simulator iPhone 16 is running in macos_eu_1');
});
