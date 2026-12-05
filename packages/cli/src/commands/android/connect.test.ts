import { getAndroidInstanceClient } from '../../lib/instance-client-factory';
import { adbAvailable } from '../../lib/adb';
import { startDetached } from '../../lib/detached';
import AndroidConnect from './connect';

jest.mock('../../lib/instance-client-factory', () => ({
  getAndroidInstanceClient: jest.fn(),
}));

jest.mock('../../lib/adb', () => ({
  ...jest.requireActual('../../lib/adb'),
  adbAvailable: jest.fn(async () => true),
}));

jest.mock('../../lib/detached', () => ({
  ...jest.requireActual('../../lib/detached'),
  startDetached: jest.fn(),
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

test('fails with a plain message, before starting a background process, when adb is missing', async () => {
  jest.mocked(adbAvailable).mockResolvedValueOnce(false);
  const command = Object.assign(Object.create(AndroidConnect.prototype), {
    parse: async () => ({ flags: { id: 'android_test', detach: true, 'adb-path': 'adb' } }),
    setParsedFlags: jest.fn(),
    error: jest.fn((message: string) => {
      throw new Error(message);
    }),
  });

  await expect(command.run()).rejects.toThrow('adb was not found on your PATH');

  expect(startDetached).not.toHaveBeenCalled();
});
