import { getAndroidInstanceClient } from '../../lib/instance-client-factory';
import AndroidConnect from './connect';

jest.mock('../../lib/instance-client-factory', () => ({
  getAndroidInstanceClient: jest.fn(),
}));

test('--no-detach runs adb from --adb-path', async () => {
  jest.mocked(getAndroidInstanceClient).mockResolvedValue({
    client: { startAdbTunnel: jest.fn().mockRejectedValue(new Error('tunnel not under test')) },
  } as never);
  const target = { id: 'android_test' };
  const lim = {};
  const command = Object.assign(Object.create(AndroidConnect.prototype), {
    parse: async () => ({ flags: { id: 'android_test', detach: false, 'adb-path': '/opt/adb' } }),
    setParsedFlags: jest.fn(),
    withAuth: async (run: () => Promise<void>) => run(),
    resolveAndroidInstance: () => target,
  });
  Object.defineProperty(command, 'client', { value: lim });

  await expect(command.run()).rejects.toThrow('tunnel not under test');

  expect(getAndroidInstanceClient).toHaveBeenCalledWith(lim, target, { adbPath: '/opt/adb' });
});
