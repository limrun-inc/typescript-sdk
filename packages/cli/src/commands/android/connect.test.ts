import { getAndroidInstanceClient } from '../../lib/instance-client-factory';
import { DetachedStartError, startDetached } from '../../lib/detached';
import AndroidConnect from './connect';

jest.mock('../../lib/instance-client-factory', () => ({
  getAndroidInstanceClient: jest.fn(),
}));

jest.mock('../../lib/detached', () => ({
  ...jest.requireActual('../../lib/detached'),
  startDetached: jest.fn(),
}));

function connectCommand(flags: Record<string, unknown>) {
  return Object.assign(Object.create(AndroidConnect.prototype), {
    parse: async () => ({ flags: { id: 'android_test', 'adb-path': 'adb', ...flags } }),
    setParsedFlags: jest.fn(),
    withAuth: async (run: () => Promise<void>) => run(),
    resolveAndroidInstance: () => ({ id: 'android_test' }),
    error: jest.fn((message: string, options?: { exit?: number }) => {
      throw Object.assign(new Error(message), { exit: options?.exit });
    }),
  });
}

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

test('--no-detach exits 127 with a plain message when adb is missing', async () => {
  const disconnect = jest.fn();
  jest.mocked(getAndroidInstanceClient).mockResolvedValue({
    client: {
      startAdbTunnel: jest
        .fn()
        .mockRejectedValue(Object.assign(new Error('spawn adb ENOENT'), { code: 'ENOENT' })),
      disconnect,
    },
  } as never);
  const command = connectCommand({ detach: false });
  Object.defineProperty(command, 'client', { value: {} });

  await expect(command.run()).rejects.toMatchObject({
    message: expect.stringMatching(/^adb was not found on your PATH/),
    exit: 127,
  });
  expect(disconnect).toHaveBeenCalled();
});

test('the background run reports a missing adb plainly instead of its log tail', async () => {
  jest
    .mocked(startDetached)
    .mockRejectedValue(new DetachedStartError('exited during startup (code 127)', 127));

  await expect(connectCommand({ detach: true, 'adb-path': '/opt/adb' }).run()).rejects.toMatchObject({
    message: expect.stringMatching(/^adb was not found at \/opt\/adb/),
    exit: 127,
  });
});
