import AndroidAdbShell from './adb-shell';
import { getAndroidInstanceClient } from '../../lib/instance-client-factory';

jest.mock('../../lib/instance-client-factory', () => ({
  ...jest.requireActual('../../lib/instance-client-factory'),
  getAndroidInstanceClient: jest.fn(),
}));

test('passes repeated arguments after -- to the device in order', async () => {
  const adbShell = jest.fn(async () => ({ stdout: '', stderr: '', exitCode: 0, truncated: false }));
  jest
    .mocked(getAndroidInstanceClient)
    .mockResolvedValue({ client: { adbShell }, disconnect: jest.fn() } as never);
  const args = [
    'start',
    '-n',
    'com.example/.MainActivity',
    '--es',
    'OPEN_SCREEN',
    'statement',
    '--es',
    'OPEN_ITEM_ID',
    'statement',
  ];
  const argv = ['--id', 'android_test', '--timeout', '5000', '--', 'am', ...args];
  const config = { runHook: async () => ({ successes: [], failures: [] }) };
  const command = Object.assign(new AndroidAdbShell(argv, config as never), {
    withAuth: async (run: () => Promise<void>) => run(),
    resolveAndroidInstance: (id: string) => ({ id }),
    ensureSecretPermissions: async () => {},
  });
  Object.defineProperty(command, 'client', { value: {} });

  await command.run();

  expect(getAndroidInstanceClient).toHaveBeenCalledWith({}, { id: 'android_test' });
  expect(adbShell).toHaveBeenCalledWith('am', args, { timeoutMs: 5000, envFromSecret: undefined });
});
