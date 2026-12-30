import IosListApps from './list-apps';
import { ensureDaemonSession, getIosInstanceClient } from '../../lib/instance-client-factory';

jest.mock('../../lib/instance-client-factory', () => ({
  ensureDaemonSession: jest.fn(),
  getIosInstanceClient: jest.fn(),
  sendSessionCommand: jest.fn(),
}));

const apps = [
  { bundleId: 'com.apple.Preferences', name: 'Settings', installType: 'system', pid: 7 },
  {
    bundleId: 'com.limrun.e2e-fixture',
    name: 'E2E Fixture',
    installType: 'user',
    installedAt: 1798027168386,
  },
  // A user app whose simulator recorded no install metadata.
  { bundleId: 'com.example.app', name: 'Example', installType: 'user' },
];

function setup(flags: Record<string, unknown>) {
  jest.mocked(ensureDaemonSession).mockResolvedValue(false);
  const client = { listApps: jest.fn().mockResolvedValue(apps) };
  jest.mocked(getIosInstanceClient).mockResolvedValue({ client, disconnect: jest.fn() } as never);
  const outputJson = jest.fn();
  const outputTable = jest.fn();
  const command = Object.assign(Object.create(IosListApps.prototype), {
    parse: async () => ({ args: {}, flags }),
    setParsedFlags: jest.fn(),
    withAuth: async (run: () => Promise<void>) => run(),
    resolveIosInstance: () => ({ id: 'ios_test', type: 'ios' }),
    outputJson,
    outputTable,
  }) as { run(): Promise<void> };
  Object.defineProperty(command, 'client', { value: {} });
  return { command, outputJson, outputTable };
}

beforeEach(() => jest.clearAllMocks());

test('shows install times in UTC and leaves them blank when the simulator reports none', async () => {
  const { command, outputTable } = setup({});
  await command.run();
  expect(outputTable).toHaveBeenCalledWith(
    ['Bundle ID', 'Name', 'Install Type', 'PID', 'Installed'],
    [
      ['com.apple.Preferences', 'Settings', 'system', 7, ''],
      ['com.limrun.e2e-fixture', 'E2E Fixture', 'user', '', '2026-12-23T11:59:28.386Z'],
      ['com.example.app', 'Example', 'user', '', ''],
    ],
  );
});

test("prints the simulator's list unchanged as JSON", async () => {
  const { command, outputJson, outputTable } = setup({ json: true });
  await command.run();
  expect(outputJson).toHaveBeenCalledWith(apps);
  expect(outputTable).not.toHaveBeenCalled();
});
