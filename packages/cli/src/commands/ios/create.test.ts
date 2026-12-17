import { Parser } from '@oclif/core';
import { Ios } from '@limrun/api';
import IosCreate from './create';
import { iosDeviceSelection } from '../../lib/ios-device-selection';

jest.mock('@limrun/api', () => {
  const actual = jest.requireActual('@limrun/api');
  return { ...actual, Ios: { ...actual.Ios, createInstanceClient: jest.fn() } };
});

jest.mock('../../lib/config', () => ({
  ...jest.requireActual('../../lib/config'),
  registerCreatedInstance: jest.fn(),
}));

function setup(flags: Record<string, unknown>) {
  const create = jest.fn().mockResolvedValue({
    metadata: { id: 'ios_test' },
    spec: { region: 'eu-north1' },
    status: { state: 'ready' },
  });
  const command = Object.assign(Object.create(IosCreate.prototype), {
    parse: async () => ({ args: {}, flags: { open: false, 'persist-ttl': '72h', ...flags } }),
    setParsedFlags: jest.fn(),
    withAuth: async (run: () => Promise<void>) => run(),
    consoleStreamUrl: () => 'https://console.example.test/stream/ios_test',
    info: jest.fn(),
  });
  Object.defineProperty(command, 'client', { value: { iosInstances: { create } } });
  return { command, create };
}

test('--tunnel names the private tunnel in the instance spec', async () => {
  const { command, create } = setup({ tunnel: 'staging' });
  await command.run();
  expect(create).toHaveBeenCalledWith(
    expect.objectContaining({ spec: { role: { permissions: [] }, tunnel: 'staging' } }),
  );
});

test('omits the tunnel without --tunnel', async () => {
  const { command, create } = setup({});
  await command.run();
  expect(create).toHaveBeenCalledWith(expect.objectContaining({ spec: { role: { permissions: [] } } }));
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

test('--snapshot-key restores and saves the simulator under that key', async () => {
  const { command, create } = setup({ 'snapshot-key': 'myapp-main' });
  create.mockResolvedValue({
    metadata: { id: 'ios_test' },
    spec: { region: 'eu-north1' },
    status: { state: 'ready', snapshot: { restore: { phase: 'restored' }, save: { phase: 'idle' } } },
  });
  await command.run();
  expect(create).toHaveBeenCalledWith(
    expect.objectContaining({ spec: { role: { permissions: [] }, snapshot: { key: 'myapp-main' } } }),
  );
  expect(command.info).toHaveBeenCalledWith('  Simulator snapshot myapp-main: restored');
});

test('warns when the simulator snapshot cannot save', async () => {
  const { command, create } = setup({ 'snapshot-key': 'myapp-main' });
  command.warn = jest.fn();
  create.mockResolvedValue({
    metadata: { id: 'ios_test' },
    spec: { region: 'eu-north1' },
    status: {
      state: 'ready',
      snapshot: {
        restore: { phase: 'failed', message: 'iOS version mismatch' },
        save: { phase: 'disabled' },
      },
    },
  });
  await command.run();
  expect(command.info).toHaveBeenCalledWith('  Simulator snapshot myapp-main: failed: iOS version mismatch');
  expect(command.warn).toHaveBeenCalledWith(expect.stringContaining('previous snapshot stays'));
});

test('omits the snapshot without --snapshot-key', async () => {
  const { command, create } = setup({});
  await command.run();
  expect(create.mock.calls[0][0].spec).not.toHaveProperty('snapshot');
});

test('--xcode-snapshot-key needs --xcode', async () => {
  const { command, create } = setup({ 'xcode-snapshot-key': 'myapp-main' });
  command.error = jest.fn((message: string) => {
    throw new Error(message);
  });
  await expect(command.run()).rejects.toThrow('require --xcode');
  expect(create).not.toHaveBeenCalled();
});

test('Xcode snapshot errors name the --xcode-snapshot-* flags', async () => {
  const { command, create } = setup({
    xcode: true,
    'xcode-snapshot-ttl': '1h',
    'xcode-snapshot-restore-keys': 'main',
  });
  command.error = jest.fn((message: string) => {
    throw Object.assign(new Error(message), { oclif: { exit: 2 } });
  });
  await expect(command.run()).rejects.toThrow(
    '--xcode-snapshot-ttl needs a save key with --xcode-snapshot-restore-keys.',
  );
  expect(create).not.toHaveBeenCalled();
});

test('--xcode-snapshot-key sets the Xcode sandbox snapshot, not the simulator one', async () => {
  const { command, create } = setup({ xcode: true, 'xcode-snapshot-key': 'build-main' });
  const xcodeCreate = jest.fn().mockRejectedValue(new Error('stop after the Xcode create request'));
  Object.assign(command.client, { xcodeInstances: { create: xcodeCreate } });
  command.client.iosInstances.delete = jest.fn();
  await expect(command.run()).rejects.toThrow('stop after the Xcode create request');
  expect(create.mock.calls[0][0].spec).not.toHaveProperty('snapshot');
  expect(xcodeCreate.mock.calls[0][0].spec.cache).toEqual({ key: 'build-main' });
});

test('restores keychain assets by name and URL without an encryption key', async () => {
  const { command, create } = setup({
    keychain: ['keychain/login.tar.gz'],
    'keychain-url': ['https://assets.example/keychain.tar.gz'],
  });
  await command.run();
  expect(create).toHaveBeenCalledWith(
    expect.objectContaining({
      spec: {
        role: { permissions: [] },
        initialAssets: [
          { kind: 'Keychain', source: 'AssetName', assetName: 'keychain/login.tar.gz' },
          { kind: 'Keychain', source: 'URL', url: 'https://assets.example/keychain.tar.gz' },
        ],
      },
    }),
  );
});

test('--os-version asks for the iOS major version with an OSVersion clue', async () => {
  const { command, create } = setup({ 'os-version': '27' });
  await command.run();
  expect(create).toHaveBeenCalledWith(
    expect.objectContaining({
      spec: { role: { permissions: [] }, clues: [{ kind: 'OSVersion', osVersion: '27' }] },
    }),
  );
});

test('iOS 27 iPhone Duo selection maps to separate OS and model fields', () => {
  expect(iosDeviceSelection('27', 'iphone-duo')).toEqual({
    clues: [{ kind: 'OSVersion', osVersion: '27' }],
    model: 'iphone-duo',
  });
});

test.each(['iphone-16-pro-max', 'ipad-pro-13'])('creates a simulator with --model %s', async (model) => {
  const { flags } = await Parser.parse(['--model', model], { flags: IosCreate.flags });
  const { command, create } = setup({ model: flags.model });
  await command.run();
  expect(create).toHaveBeenCalledWith(expect.objectContaining({ spec: expect.objectContaining({ model }) }));
});

test('iOS create exposes the supported iOS versions', () => {
  expect(IosCreate.flags['os-version'].options).toEqual(['17', '18', '26', '27']);
});

test('--proxy names the proxy in the instance spec, apart from any tunnel', async () => {
  const { command, create } = setup({ proxy: 'residential' });
  create.mockResolvedValue({
    metadata: { id: 'ios_test' },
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
  await expect(command.run()).rejects.toThrow('ios_test uses no proxy, not residential');
});

test('--proxy and --tunnel cannot be combined', async () => {
  const parse = Parser.parse(['--proxy', 'residential', '--tunnel', 'staging'], { flags: IosCreate.flags });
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
    return { ...test, list };
  };

  test('asks for the proxy Limrun runs', async () => {
    const { command, create, list } = withSaved({ proxy: 'managed' }, ['other']);
    create.mockResolvedValue({
      metadata: { id: 'ios_test', createdAt: '2026-11-26T10:00:00Z' },
      spec: { region: 'eu-north1', residentialProxy: true },
      status: { state: 'ready', apiUrl: 'https://example/v1/ios_test', token: 't' },
    });
    await command.run();
    expect(list).toHaveBeenCalledWith({ organizationId: 'org_test' });
    expect(create.mock.calls[0][0].spec.proxy).toBe('limrun/residential');
  });

  test('stays a saved proxy that is itself named managed', async () => {
    const { command, create } = withSaved({ proxy: 'managed' }, ['managed']);
    create.mockResolvedValue({
      metadata: { id: 'ios_test', createdAt: '2026-11-26T10:00:00Z' },
      spec: { region: 'eu-north1', proxy: { id: 'proxy_1', name: 'managed', domains: ['example.com'] } },
      status: { state: 'ready', apiUrl: 'https://example/v1/ios_test', token: 't' },
    });
    await command.run();
    expect(create.mock.calls[0][0].spec.proxy).toBe('managed');
    expect(command.info).toHaveBeenCalledWith(expect.stringContaining('saved proxy named managed'));
  });
});

describe('--residential-proxy', () => {
  const made = (spec: Record<string, unknown>) => ({
    metadata: { id: 'ios_test' },
    spec: { region: 'eu-north1', ...spec },
    status: { state: 'ready' },
  });

  // An API that predates the residential proxy ignores an unknown field, and refuses this value.
  test('asks for it as the proxy value an older API refuses', async () => {
    const { command, create } = setup({ 'residential-proxy': true });
    create.mockResolvedValue(made({ residentialProxy: true }));
    await command.run();
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ spec: { role: { permissions: [] }, proxy: 'limrun/residential' } }),
    );
  });

  test('a returned instance that is not on it is an error, not a success', async () => {
    const direct = setup({ 'residential-proxy': true, 'reuse-if-exists': true });
    direct.create.mockResolvedValue(made({}));
    await expect(direct.command.run()).rejects.toThrow('ios_test uses no proxy, not the managed proxy');
  });

  test('a returned instance on it that nobody asked for is an error', async () => {
    const { command, create } = setup({ 'reuse-if-exists': true });
    create.mockResolvedValue(made({ residentialProxy: true }));
    await expect(command.run()).rejects.toThrow('uses the managed proxy, and none was asked for');
  });

  test.each([
    ['--proxy', 'mine'],
    ['--tunnel', 'staging'],
  ])('cannot be combined with %s', async (flag, value) => {
    const parse = Parser.parse(['--residential-proxy', flag, value], { flags: IosCreate.flags });
    await expect(parse).rejects.toThrow(/cannot also be provided/);
  });
});

describe('--snapshot-encryption-key', () => {
  const encryptionKey = Buffer.alloc(32, 7).toString('base64');
  const restored = { restore: { phase: 'restored', key: 'myapp-main' }, save: { phase: 'idle' } };

  function encrypted(flags: Record<string, unknown>, restore: jest.Mock) {
    const env = setup(flags);
    env.create.mockResolvedValue({
      metadata: { id: 'ios_test' },
      spec: { region: 'eu-north1' },
      status: { state: 'ready', apiUrl: 'https://instance.example.test/ios/api', token: 'instance-token' },
    });
    (Ios.createInstanceClient as jest.Mock).mockResolvedValue({
      restoreSnapshot: restore,
      disconnect: jest.fn(),
    });
    return env;
  }

  afterEach(() => (Ios.createInstanceClient as jest.Mock).mockReset());

  test('sends the key to the simulator, never the spec, and grants the snapshot asset', async () => {
    const restore = jest.fn().mockResolvedValue(restored);
    const { command, create } = encrypted(
      { 'snapshot-key': 'myapp-main', 'snapshot-encryption-key': encryptionKey },
      restore,
    );
    await command.run();
    const params = create.mock.calls[0][0];
    expect(params.spec).not.toHaveProperty('snapshot');
    expect(JSON.stringify(params)).not.toContain(encryptionKey);
    expect(params.spec.role.permissions).toEqual([
      'asset:name/shared/myapp-main:read',
      'asset:name/shared/myapp-main:create',
      'asset:name/shared/myapp-main:upload',
      'asset:name/shared/myapp-main:update',
    ]);
    expect(restore).toHaveBeenCalledWith({ key: 'myapp-main', encryptionKey });
    expect(command.info).toHaveBeenCalledWith('  Simulator snapshot myapp-main (encrypted): restored');
  });

  test('initial apps and keychains fail before the instance is created', async () => {
    const { command, create } = encrypted(
      {
        'snapshot-key': 'myapp-main',
        'snapshot-encryption-key': encryptionKey,
        'install-url': ['https://x/app.zip'],
      },
      jest.fn(),
    );
    await expect(command.run()).rejects.toThrow('cannot be combined with --install-url');
    expect(create).not.toHaveBeenCalled();
  });

  test('--reuse-if-exists fails before the instance is created', async () => {
    const { command, create } = encrypted(
      { 'snapshot-key': 'myapp-main', 'snapshot-encryption-key': encryptionKey, 'reuse-if-exists': true },
      jest.fn(),
    );
    await expect(command.run()).rejects.toThrow('cannot be combined with --reuse-if-exists');
    expect(create).not.toHaveBeenCalled();
  });

  test('an empty key fails before the instance is created', async () => {
    const { command, create } = encrypted(
      { 'snapshot-key': 'myapp-main', 'snapshot-encryption-key': '' },
      jest.fn(),
    );
    await expect(command.run()).rejects.toThrow('--snapshot-encryption-key');
    expect(create).not.toHaveBeenCalled();
  });

  test('a malformed key fails before the instance is created', async () => {
    const { command, create } = encrypted(
      { 'snapshot-key': 'myapp-main', 'snapshot-encryption-key': Buffer.alloc(16).toString('base64') },
      jest.fn(),
    );
    await expect(command.run()).rejects.toThrow(
      '--snapshot-encryption-key must be 32 bytes in standard base64',
    );
    expect(create).not.toHaveBeenCalled();
  });

  test('without --snapshot-key the key fails before the instance is created', async () => {
    const { command, create } = encrypted({ 'snapshot-encryption-key': encryptionKey }, jest.fn());
    await expect(command.run()).rejects.toThrow('--snapshot-encryption-key needs --snapshot-key');
    expect(create).not.toHaveBeenCalled();
  });

  test('a wrong key warns that the earlier snapshot is kept', async () => {
    const restore = jest.fn().mockResolvedValue({
      restore: {
        phase: 'failed',
        reason: 'key_mismatch',
        message: 'the encryption key does not open the snapshot',
      },
      save: { phase: 'idle' },
    });
    const { command } = encrypted(
      { 'snapshot-key': 'myapp-main', 'snapshot-encryption-key': encryptionKey },
      restore,
    );
    command.warn = jest.fn();
    await command.run();
    expect(command.warn).toHaveBeenCalledWith(expect.stringContaining('Check --snapshot-encryption-key'));
  });

  test('a restore that fails names the running instance', async () => {
    const restore = jest.fn().mockRejectedValue(new Error('Disk snapshot request failed: 409'));
    const { command } = encrypted(
      { 'snapshot-key': 'myapp-main', 'snapshot-encryption-key': encryptionKey },
      restore,
    );
    command.error = jest.fn((message: string) => {
      throw new Error(message);
    });
    await expect(command.run()).rejects.toThrow('Delete it with: lim ios delete ios_test');
  });

  test('a restore that cannot start with --rm deletes the instance', async () => {
    const { command } = encrypted(
      { 'snapshot-key': 'myapp-main', 'snapshot-encryption-key': encryptionKey, rm: true },
      jest.fn(),
    );
    (Ios.createInstanceClient as jest.Mock).mockRejectedValue(new Error('connect ECONNREFUSED'));
    const del = jest.fn().mockResolvedValue(undefined);
    Object.assign(command.client.iosInstances, { delete: del });
    command.error = jest.fn((message: string) => {
      throw new Error(message);
    });
    await expect(command.run()).rejects.toThrow('Simulator snapshot restore failed: connect ECONNREFUSED');
    expect(del).toHaveBeenCalledWith('ios_test');
  });

  test('a restore that fails with --rm deletes the instance', async () => {
    const restore = jest.fn().mockRejectedValue(new Error('Disk snapshot request failed: 409'));
    const { command } = encrypted(
      { 'snapshot-key': 'myapp-main', 'snapshot-encryption-key': encryptionKey, rm: true },
      restore,
    );
    const del = jest.fn().mockResolvedValue(undefined);
    Object.assign(command.client.iosInstances, { delete: del });
    command.error = jest.fn((message: string) => {
      throw new Error(message);
    });
    await expect(command.run()).rejects.toThrow('Simulator snapshot restore failed');
    expect(del).toHaveBeenCalledWith('ios_test');
  });
});
