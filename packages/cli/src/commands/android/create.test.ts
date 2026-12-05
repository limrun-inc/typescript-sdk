import { createInstanceClient } from '@limrun/api';
import { DetachedStartError, startDetached } from '../../lib/detached';
import AndroidCreate, { androidDeviceSelection } from './create';

jest.mock('../../lib/detached', () => ({
  ...jest.requireActual('../../lib/detached'),
  startDetached: jest.fn(),
}));

jest.mock('@limrun/api', () => ({
  ...jest.requireActual('@limrun/api'),
  createInstanceClient: jest.fn(),
}));

jest.mock('../../lib/config', () => ({
  ...jest.requireActual('../../lib/config'),
  registerCreatedInstance: jest.fn(),
}));

const captureClient = {
  startRecording: jest.fn().mockResolvedValue(undefined),
  startAppLogCapture: jest.fn().mockResolvedValue(undefined),
  startEventCapture: jest.fn().mockResolvedValue(undefined),
  startPerformanceCapture: jest.fn().mockResolvedValue(undefined),
  disconnect: jest.fn(),
};

jest.mock('@limrun/api', () => ({
  ...jest.requireActual('@limrun/api'),
  createInstanceClient: jest.fn(async () => captureClient),
}));

test('Android 15 tablet selection maps to separate OS and model fields', () => {
  expect(androidDeviceSelection('15', 'tablet')).toEqual({
    clues: [{ kind: 'OSVersion', osVersion: '15' }],
    model: 'tablet',
  });
});

test('Android create exposes supported OS versions and models', () => {
  expect(AndroidCreate.flags['os-version'].options).toEqual(['14', '15']);
  expect(AndroidCreate.flags.model.options).toEqual(['phone', 'tablet']);
});

function setup(flags: Record<string, unknown>) {
  const create = jest
    .fn()
    .mockResolvedValue({ metadata: { id: 'android_test' }, status: { state: 'ready' } });
  const command = Object.assign(Object.create(AndroidCreate.prototype), {
    parse: async () => ({
      flags: { connect: false, open: false, 'persist-ttl': '72h', ...flags },
    }),
    setParsedFlags: jest.fn(),
    withAuth: async (run: () => Promise<void>) => run(),
    consoleStreamUrl: () => 'https://console.example.test/stream/android_test',
    info: jest.fn(),
    output: jest.fn(),
    warn: jest.fn(),
    logToStderr: jest.fn(),
  });
  Object.defineProperty(command, 'client', { value: { androidInstances: { create } } });
  return { command, create };
}

test('--tunnel names the private tunnel in the instance spec', async () => {
  const { command, create } = setup({ tunnel: 'staging' });

  await command.run();

  expect(create).toHaveBeenCalledWith(
    expect.objectContaining({ spec: { role: { permissions: [] }, tunnel: 'staging' } }),
  );
});

test('--tunnel-header adds the headers to the instance spec', async () => {
  const { command, create } = setup({ tunnel: 'staging', 'tunnel-header': ['X-Run-Id: run-4812'] });

  await command.run();

  expect(create).toHaveBeenCalledWith(
    expect.objectContaining({
      spec: { role: { permissions: [] }, tunnel: 'staging', tunnelHeaders: { 'X-Run-Id': 'run-4812' } },
    }),
  );
});

test('omits tunnelHeaders without --tunnel-header', async () => {
  const { command, create } = setup({ tunnel: 'staging' });

  await command.run();

  expect(create.mock.calls[0][0].spec).not.toHaveProperty('tunnelHeaders');
});

test('--perf starts a performance capture kept for --persist-ttl once the instance is ready', async () => {
  const { command, create } = setup({ perf: true, 'persist-ttl': '24h' });
  create.mockResolvedValue({
    metadata: { id: 'android_test' },
    status: { state: 'ready', apiUrl: 'https://instance.example.test/android/api', token: 'instance-token' },
  });

  await command.run();

  expect(captureClient.startPerformanceCapture).toHaveBeenCalledWith({ ttlSeconds: 86400 });
  expect(captureClient.startEventCapture).not.toHaveBeenCalled();
  expect(captureClient.disconnect).toHaveBeenCalled();
  expect(command.info).toHaveBeenCalledWith('Started persisted performance capture (kept for 24h).');
});

describe('--connect in the background', () => {
  beforeEach(() => jest.mocked(startDetached).mockReset());

  test('starts android connect through startDetached and prints the PID that holds the tunnel', async () => {
    jest.mocked(startDetached).mockResolvedValue({ pid: 99, logPath: '/tmp/connect.log', ready: {} });
    const { command } = setup({ connect: true, daemon: true, 'adb-path': '/opt/adb', 'api-key': 'k' });

    await command.run();

    expect(startDetached).toHaveBeenCalledWith({
      name: 'android-connect-android_test',
      args: ['android', 'connect', '--id', 'android_test', '--adb-path', '/opt/adb', '--api-key', 'k'],
    });
    expect(command.output).toHaveBeenCalledWith('- kill 99');
  });

  test('warns instead of failing when the tunnel does not come up, since the instance exists', async () => {
    jest.mocked(startDetached).mockRejectedValue(new Error('exited during startup (code 1)'));
    const { command } = setup({ connect: true, daemon: true });

    await command.run();

    expect(command.warn).toHaveBeenCalledWith(
      expect.stringMatching(/exited during startup[\s\S]*lim android connect --id android_test/),
    );
    expect(command.output).not.toHaveBeenCalledWith(expect.stringMatching(/^- kill/));
  });

  test('says adb is missing, without a warning, when android connect exits for a missing adb', async () => {
    jest
      .mocked(startDetached)
      .mockRejectedValue(new DetachedStartError('exited during startup (code 127)', 127));
    const { command } = setup({ connect: true, daemon: true, json: true, 'adb-path': 'adb' });
    command.outputJson = jest.fn();

    await command.run();

    expect(command.warn).not.toHaveBeenCalled();
    expect(command.logToStderr).toHaveBeenCalledWith(
      expect.stringMatching(/^adb was not found on your PATH, so no ADB tunnel was started[\s\S]*adb-shell/),
    );
    expect(command.outputJson).toHaveBeenCalled();
  });
});

test('--connect in the foreground runs adb from --adb-path', async () => {
  jest.mocked(createInstanceClient).mockResolvedValue({
    startAdbTunnel: jest.fn().mockRejectedValue(new Error('tunnel not under test')),
  } as never);
  const { command, create } = setup({ connect: true, daemon: false, 'adb-path': '/opt/adb' });
  create.mockResolvedValue({
    metadata: { id: 'android_test' },
    status: { state: 'ready', apiUrl: 'https://api.example.test', token: 't' },
  });
  command.shouldSuppressInfo = () => false;

  await expect(command.run()).rejects.toThrow('tunnel not under test');

  expect(createInstanceClient).toHaveBeenCalledWith(expect.objectContaining({ adbPath: '/opt/adb' }));
});

describe('--connect in the foreground without adb', () => {
  const missing = Object.assign(new Error('spawn adb ENOENT'), { code: 'ENOENT' });

  function foreground(flags: Record<string, unknown>) {
    const direct = { startAdbTunnel: jest.fn().mockRejectedValue(missing), disconnect: jest.fn() };
    jest.mocked(createInstanceClient).mockResolvedValue(direct as never);
    const { command, create } = setup({ connect: true, daemon: false, 'adb-path': 'adb', ...flags });
    create.mockResolvedValue({
      metadata: { id: 'android_test' },
      status: { state: 'ready', apiUrl: 'https://api.example.test', token: 't' },
    });
    command.shouldSuppressInfo = () => false;
    return { command, direct };
  }

  test('says so and returns with the instance created', async () => {
    const { command, direct } = foreground({});

    await command.run();

    expect(command.logToStderr).toHaveBeenCalledWith(
      expect.stringMatching(/^adb was not found on your PATH/),
    );
    expect(command.output).toHaveBeenCalledWith('Created instance android_test');
    expect(direct.disconnect).toHaveBeenCalled();
  });

  test('stays in the foreground under --rm so Ctrl+C still deletes the instance', async () => {
    const handlers: Record<string, () => void> = {};
    const on = jest.spyOn(process, 'on').mockImplementation(((event: string, handler: () => void) => {
      handlers[event] = handler;
      return process;
    }) as typeof process.on);
    try {
      const { command, direct } = foreground({ rm: true });
      const running = command.run();
      for (let i = 0; i < 20 && !command.info.mock.calls.some(([m]: [string]) => m.startsWith('Press')); i++)
        await new Promise(setImmediate);

      expect(command.info).toHaveBeenCalledWith('Press Ctrl+C to delete the instance.');
      expect(direct.disconnect).not.toHaveBeenCalled();
      handlers['SIGTERM']!();
      await running;
      expect(direct.disconnect).toHaveBeenCalled();
    } finally {
      on.mockRestore();
    }
  });

  test('still fails on other tunnel errors', async () => {
    const { command, direct } = foreground({});
    direct.startAdbTunnel.mockRejectedValue(new Error('handshake failed'));

    await expect(command.run()).rejects.toThrow('handshake failed');
  });
});
