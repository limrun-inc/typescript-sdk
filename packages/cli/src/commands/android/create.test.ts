import { Parser } from '@oclif/core';
import { createInstanceClient } from '@limrun/api';
import { startDetached } from '../../lib/detached';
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
  registerCreatedInstance: jest.fn(({ metadata, status }) => ({
    id: metadata.id,
    type: 'android',
    metadata,
    ...status,
  })),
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
  expect(AndroidCreate.flags['os-version'].options).toEqual(['14', '15', '16', '17']);
  expect(AndroidCreate.flags.model.options).toEqual(['phone', 'tablet', 'foldable']);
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
  const remove = jest.fn().mockResolvedValue(undefined);
  Object.defineProperty(command, 'client', { value: { androidInstances: { create, delete: remove } } });
  return { command, create, remove };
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

// Lets delegatedPermissionsFromFlags see the flags, as BaseCommand.setParsedFlags does.
function keepParsedFlags(command: object) {
  Object.assign(command, {
    setParsedFlags(this: { _parsedFlags?: unknown }, flags: Record<string, unknown>) {
      this._parsedFlags = flags;
    },
  });
}

test('--tunnel-header-from-secret adds secret references and grants the instance read on them', async () => {
  const { command, create } = setup({
    tunnel: 'staging',
    'tunnel-header-from-secret': ['Authorization=proxy-key', 'X-Team=name/team-id'],
  });
  keepParsedFlags(command);
  await command.run();
  expect(create).toHaveBeenCalledWith(
    expect.objectContaining({
      spec: {
        role: { permissions: ['secret:name/proxy-key:read', 'secret:name/team-id:read'] },
        tunnel: 'staging',
        tunnelHeadersFromSecret: { Authorization: 'name/proxy-key', 'X-Team': 'name/team-id' },
      },
    }),
  );
});

test('a header in both --tunnel-header and --tunnel-header-from-secret fails before the instance is created', async () => {
  const { command, create } = setup({
    'tunnel-header': ['authorization: Bearer x'],
    'tunnel-header-from-secret': ['Authorization=proxy-key'],
  });
  await expect(command.run()).rejects.toThrow(
    'Header "Authorization" is in both --tunnel-header and --tunnel-header-from-secret.',
  );
  expect(create).not.toHaveBeenCalled();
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

  test('--quiet prints only the instance ID while the tunnel runs', async () => {
    jest.mocked(startDetached).mockResolvedValue({ pid: 99, logPath: '/tmp/connect.log', ready: {} });
    const { command } = setup({ connect: true, daemon: true });
    command.isQuietEnabled = () => true;
    await command.run();
    expect(command.output.mock.calls).toEqual([['android_test']]);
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

  test('notes a missing adb instead of warning', async () => {
    jest
      .mocked(startDetached)
      .mockRejectedValue(new Error('exited during startup (code 2)\nspawn adb ENOENT'));
    const { command } = setup({ connect: true, daemon: true });

    await command.run();

    expect(command.warn).not.toHaveBeenCalled();
    expect(command.logToStderr).toHaveBeenCalledWith(expect.stringMatching(/^adb not found/));
  });

  test.each([
    [false, 'Created instance android_test'],
    [true, 'android_test'],
  ])('still prints the instance when the tunnel fails, quiet=%s', async (quiet, line) => {
    jest.mocked(startDetached).mockRejectedValue(new Error('spawn adb ENOENT'));
    const { command } = setup({ connect: true, daemon: true });
    command.isQuietEnabled = () => quiet;

    await command.run();

    expect(command.output).toHaveBeenCalledWith(line);
  });
});

test('--connect in the foreground runs adb from --adb-path', async () => {
  jest.mocked(createInstanceClient).mockResolvedValue({
    startAdbTunnel: jest.fn().mockRejectedValue(new Error('tunnel not under test')),
  } as never);
  const { command, create, remove } = setup({ connect: true, daemon: false, 'adb-path': '/opt/adb' });
  create.mockResolvedValue({
    metadata: { id: 'android_test' },
    status: { state: 'ready', apiUrl: 'https://api.example.test', token: 't' },
  });
  command.shouldSuppressInfo = () => false;

  await expect(command.run()).rejects.toThrow('tunnel not under test');

  expect(createInstanceClient).toHaveBeenCalledWith(expect.objectContaining({ adbPath: '/opt/adb' }));
});

describe('--connect in the foreground without adb', () => {
  function foreground(flags: Record<string, unknown>) {
    const missing = Object.assign(new Error('spawn adb ENOENT'), { code: 'ENOENT' });
    const direct = { startAdbTunnel: jest.fn().mockRejectedValue(missing), disconnect: jest.fn() };
    jest.mocked(createInstanceClient).mockResolvedValue(direct as never);
    const { command, create, remove } = setup({ connect: true, daemon: false, 'adb-path': 'adb', ...flags });
    create.mockResolvedValue({
      metadata: { id: 'android_test' },
      status: { state: 'ready', apiUrl: 'https://api.example.test', token: 't' },
    });
    return { command, direct, remove };
  }

  test('notes it, prints the instance and returns', async () => {
    const { command, direct } = foreground({});

    await command.run();

    expect(command.logToStderr).toHaveBeenCalledWith(expect.stringMatching(/^adb not found/));
    expect(command.output).toHaveBeenCalledWith('Created instance android_test');
    expect(direct.disconnect).toHaveBeenCalled();
  });

  test('keeps waiting under --rm so Ctrl+C still deletes the instance', async () => {
    const handlers: Record<string, () => void> = {};
    const on = jest.spyOn(process, 'on').mockImplementation(((event: string, handler: () => void) => {
      handlers[event] = handler;
      return process;
    }) as typeof process.on);
    try {
      const { command, direct, remove } = foreground({ rm: true });
      const running = command.run();
      for (let i = 0; i < 20 && !command.info.mock.calls.some(([m]: [string]) => m.startsWith('Press')); i++)
        await new Promise(setImmediate);

      expect(command.info).toHaveBeenCalledWith('Press Ctrl+C to delete the instance.');
      expect(direct.disconnect).not.toHaveBeenCalled();
      handlers['SIGTERM']!();
      await running;
      expect(direct.disconnect).toHaveBeenCalled();
      expect(remove).toHaveBeenCalledWith('android_test');
    } finally {
      on.mockRestore();
    }
  });
});

test('--proxy names the proxy in the instance spec, apart from any tunnel', async () => {
  const { command, create } = setup({ proxy: 'residential' });
  create.mockResolvedValue({
    metadata: { id: 'android_test' },
    spec: { proxy: { id: 'proxy_1', name: 'residential', domains: ['example.com'] } },
    status: { state: 'ready' },
  });
  await command.run();
  expect(create).toHaveBeenCalledWith(
    expect.objectContaining({ spec: { role: { permissions: [] }, proxy: 'residential' } }),
  );
});

test('--proxy fails when a reused instance does not use that proxy', async () => {
  const { command } = setup({ proxy: 'residential', 'reuse-if-exists': true });
  await expect(command.run()).rejects.toThrow('android_test uses no proxy, not residential');
});

test('--proxy and --tunnel cannot be combined', async () => {
  const parse = Parser.parse(['--proxy', 'residential', '--tunnel', 'staging'], {
    flags: AndroidCreate.flags,
  });
  await expect(parse).rejects.toThrow(/cannot also be provided/);
});

// The saved proxies are read through the organization the key belongs to.
jest.mock('../../lib/backend', () => ({
  ...jest.requireActual('../../lib/backend'),
  whoAmI: jest.fn().mockResolvedValue('org_test'),
}));

describe('--proxy managed', () => {
  const withSaved = (flags: Record<string, unknown>, names: string[]) => {
    const test = setup(flags);
    const list = jest.fn().mockResolvedValue({ proxies: names.map((name) => ({ name })) });
    Object.assign(test.command.client, { proxies: { list } });
    return test;
  };

  test('asks for the proxy Limrun runs, with a country when one is named', async () => {
    const { command, create } = withSaved({ proxy: 'managed', 'proxy-country': 'de' }, ['other']);
    create.mockResolvedValue({
      metadata: { id: 'android_test' },
      spec: { residentialProxy: true, proxyCountry: 'DE' },
      status: { state: 'ready' },
    });
    await command.run();
    expect(create.mock.calls[0][0].spec.proxy).toBe('limrun/residential/DE');
  });

  test('a country on a saved proxy is refused before anything is created', async () => {
    const { command, create } = withSaved({ proxy: 'mine', 'proxy-country': 'DE' }, ['mine']);
    await expect(command.run()).rejects.toThrow('applies to --proxy managed only');
    expect(create).not.toHaveBeenCalled();
  });
});

describe('--rm', () => {
  test('without a tunnel, waits for Ctrl+C and then deletes the instance', async () => {
    const { command, remove } = setup({ rm: true });
    command.info.mockImplementation((line: string) => {
      if (!line.startsWith('Press Ctrl+C')) return;
      expect(remove).not.toHaveBeenCalled();
      process.emit('SIGINT');
    });
    await command.run();
    expect(remove).toHaveBeenCalledWith('android_test');
  });

  test('deletes the instance when a later step fails', async () => {
    const { command, remove } = setup({ rm: true, record: true });
    // The instance of setup has no apiUrl, so its captures cannot start.
    await expect(command.run()).rejects.toThrow('cannot start captures');
    expect(remove).toHaveBeenCalledTimes(1);
  });

  test('a Ctrl+C while the instance is being created still deletes it', async () => {
    const { command, create, remove } = setup({ rm: true });
    create.mockImplementation(async () => {
      process.emit('SIGINT');
      return { metadata: { id: 'android_test' }, status: { state: 'ready' } };
    });
    await command.run();
    expect(remove).toHaveBeenCalledWith('android_test');
  });
});
