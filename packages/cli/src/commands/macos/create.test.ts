import { Parser } from '@oclif/core';
import MacosCreate from './create';
import { openInBrowser } from '../../lib/browser';
import { MacosEgressHeadersError } from '@limrun/api';

jest.mock('../../lib/browser', () => ({ openInBrowser: jest.fn().mockResolvedValue(true) }));

jest.mock('../../lib/config', () => ({
  ...jest.requireActual('../../lib/config'),
  registerCreatedInstance: jest.fn(),
}));

function setup(flags: Record<string, unknown>) {
  const instance = {
    metadata: { id: 'macos_test', createdAt: '2026-11-26T10:00:00Z' },
    spec: { region: 'us-west2' },
    status: { state: 'ready', apiUrl: 'https://macos.example/v1/macos_test', token: 't' },
  };
  const create = jest.fn().mockResolvedValue(instance);
  const del = jest.fn().mockResolvedValue(undefined);
  const guest = {
    disconnect: jest.fn(),
    restoreSnapshot: jest.fn().mockResolvedValue({ phase: 'restored', key: 'my-mac' }),
    startRecording: jest.fn().mockResolvedValue('rec-1'),
    startAppLogCapture: jest.fn().mockResolvedValue(undefined),
    startEventCapture: jest.fn().mockResolvedValue(undefined),
    startPerformanceCapture: jest.fn().mockResolvedValue(undefined),
    installApp: jest.fn().mockResolvedValue({ bundleId: 'com.example.hello' }),
  };
  const createClient = jest.fn().mockResolvedValue(guest);
  const info = jest.fn();
  const command = Object.assign(Object.create(MacosCreate.prototype), {
    parse: async () => ({
      args: {},
      flags: { record: false, events: false, perf: false, open: false, 'persist-ttl': '72h', ...flags },
    }),
    setParsedFlags: jest.fn(),
    withAuth: async (run: () => Promise<void>) => run(),
    consoleStreamUrl: () => 'https://console.example/stream/macos_test',
    info,
    output: jest.fn(),
    shouldSuppressInfo: () => false,
  });
  const getOrUpload = jest.fn(async ({ name }: { name: string }) => ({
    name,
    signedDownloadUrl: `https://storage.example/${name}`,
  }));
  const list = jest.fn(async ({ nameFilter }: { nameFilter: string }) => [
    { name: nameFilter, signedDownloadUrl: 'https://storage.example/pr-12-macos.tar.gz', md5: 'abc' },
  ]);
  Object.defineProperty(command, 'client', {
    value: { macosInstances: { create, createClient, delete: del }, assets: { getOrUpload, list } },
  });
  return { command, create, createClient, del, guest, info, getOrUpload, list };
}

test('--snapshot-key grants the asset permissions, records the key and restores once the instance is ready', async () => {
  const { command, create, guest, info } = setup({ 'snapshot-key': 'my-mac' });
  await command.run();
  expect(create).toHaveBeenCalledWith(
    expect.objectContaining({
      spec: {
        role: {
          permissions: [
            'asset:name/my-mac*:read',
            'asset:name/my-mac:create',
            'asset:name/my-mac:upload',
            'asset:name/my-mac:update',
          ],
        },
        snapshot: { key: 'my-mac' },
      },
    }),
  );
  expect(guest.restoreSnapshot).toHaveBeenCalledWith(expect.objectContaining({ key: 'my-mac' }));
  expect(info).toHaveBeenCalledWith(expect.stringMatching(/^Disk snapshot: restored my-mac in \d+s\.$/));
});

test('--snapshot-restore-keys restores from those names in order', async () => {
  const { command, create, guest } = setup({
    'snapshot-key': 'pr-51',
    'snapshot-restore-keys': 'pr-51,main',
  });
  await command.run();
  expect(create).toHaveBeenCalledWith(
    expect.objectContaining({
      spec: expect.objectContaining({ snapshot: { key: 'pr-51', restoreKeys: ['pr-51', 'main'] } }),
    }),
  );
  expect(guest.restoreSnapshot).toHaveBeenCalledWith(
    expect.objectContaining({ key: 'pr-51', restoreKeys: ['pr-51', 'main'] }),
  );
});

test('--snapshot-exclude-paths sends the paths the save leaves out with the key', async () => {
  const { command, guest } = setup({
    'snapshot-key': 'my-mac',
    'snapshot-exclude-paths': '~/**/node_modules, ~/MyApp/build',
  });
  await command.run();
  expect(guest.restoreSnapshot).toHaveBeenCalledWith(
    expect.objectContaining({ key: 'my-mac', excludePaths: ['~/**/node_modules', '~/MyApp/build'] }),
  );
});

test('creates no guest client without a snapshot or captures', async () => {
  const { command, create, createClient } = setup({});
  await command.run();
  expect(create).toHaveBeenCalledWith(expect.objectContaining({ spec: { role: { permissions: [] } } }));
  expect(createClient).not.toHaveBeenCalled();
});

test('starts the persisted captures with the TTL', async () => {
  const { command, guest } = setup({
    record: true,
    events: true,
    perf: true,
    'app-logs': 'com.example.app',
    'persist-ttl': '24h',
  });
  await command.run();
  const persist = { ttlSeconds: 86400 };
  expect(guest.startRecording).toHaveBeenCalledWith(expect.objectContaining({ persist }));
  expect(guest.startAppLogCapture).toHaveBeenCalledWith({ bundleId: 'com.example.app', persist });
  expect(guest.startEventCapture).toHaveBeenCalledWith({ persist });
  expect(guest.startPerformanceCapture).toHaveBeenCalledWith({ ttlSeconds: 86400 });
});

test('a bad --persist-ttl fails before the instance is created', async () => {
  const { command, create } = setup({ record: true, 'persist-ttl': 'soon' });
  await expect(command.run()).rejects.toThrow();
  expect(create).not.toHaveBeenCalled();
});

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

test('a malformed --tunnel-header fails before the instance is created', async () => {
  const { command, create } = setup({ 'tunnel-header': ['X-Run-Id run-4812'] });
  await expect(command.run()).rejects.toThrow("--tunnel-header #1 must look like 'Name: value'.");
  expect(create).not.toHaveBeenCalled();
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
    'tunnel-header-from-secret': ['Authorization=proxy-key'],
  });
  keepParsedFlags(command);
  await command.run();
  expect(create).toHaveBeenCalledWith(
    expect.objectContaining({
      spec: {
        role: { permissions: ['secret:name/proxy-key:read'] },
        tunnel: 'staging',
        tunnelHeadersFromSecret: { Authorization: 'name/proxy-key' },
      },
    }),
  );
});

test('passes the egress set to the SDK in the create spec, which applies it before create returns', async () => {
  const { command, create, createClient } = setup({
    'egress-domain': ['api.example.com', '*.example.net'],
    'egress-header': ['X-Run-Id: run-4812', 'X-Team: mobile'],
    'egress-header-from-secret': ['Authorization=api-key'],
  });
  keepParsedFlags(command);
  await command.run();
  expect(create.mock.calls[0][0].spec).toEqual({
    role: { permissions: ['secret:name/api-key:read'] },
    egress: {
      headers: {
        domains: ['api.example.com', '*.example.net'],
        values: { 'X-Run-Id': 'run-4812', 'X-Team': 'mobile' },
        fromSecret: { Authorization: 'name/api-key' },
      },
    },
  });
  // The SDK labels the instance for reuse; the CLI passes --label as given.
  expect(create.mock.calls[0][0]).not.toHaveProperty('metadata');
  expect(createClient).not.toHaveBeenCalled();
});

test('--egress-domain alone passes only the domains', async () => {
  const { command, create } = setup({ 'egress-domain': ['api.example.com'] });
  await command.run();
  expect(create.mock.calls[0][0].spec.egress).toEqual({ headers: { domains: ['api.example.com'] } });
});

test('omits egress without --egress-domain', async () => {
  const { command, create } = setup({});
  await command.run();
  expect(create.mock.calls[0][0].spec).not.toHaveProperty('egress');
});

test('--egress-header without --egress-domain fails before the instance is created', async () => {
  const { command, create } = setup({ 'egress-header': ['X-Run-Id: run-4812'] });
  await expect(command.run()).rejects.toThrow('--egress-header needs at least one --egress-domain.');
  expect(create).not.toHaveBeenCalled();
});

test('--egress-header-from-secret without --egress-domain fails before the instance is created', async () => {
  const { command, create } = setup({ 'egress-header-from-secret': ['Authorization=api-key'] });
  await expect(command.run()).rejects.toThrow(
    '--egress-header-from-secret needs at least one --egress-domain.',
  );
  expect(create).not.toHaveBeenCalled();
});

test('a header in both --egress-header and --egress-header-from-secret fails before the instance is created', async () => {
  const { command, create } = setup({
    'egress-domain': ['api.example.com'],
    'egress-header': ['authorization: Bearer x'],
    'egress-header-from-secret': ['Authorization=api-key'],
  });
  await expect(command.run()).rejects.toThrow(
    'Header "Authorization" is in both --egress-header and --egress-header-from-secret.',
  );
  expect(create).not.toHaveBeenCalled();
});

test('a malformed --egress-header fails before the instance is created', async () => {
  const { command, create } = setup({
    'egress-domain': ['api.example.com'],
    'egress-header': ['X-Run-Id run-4812'],
  });
  await expect(command.run()).rejects.toThrow("--egress-header #1 must look like 'Name: value'.");
  expect(create).not.toHaveBeenCalled();
});

describe('when the SDK fails to set the egress headers', () => {
  const instance = { metadata: { id: 'macos_test' } } as never;
  const refused = Object.assign(new Error('Setting the egress headers failed: 400 refused'), { status: 400 });

  function failing(deleted: boolean) {
    const result = setup({ 'egress-domain': ['api.example.com'], 'egress-header': ['X-Run-Id: run-4812'] });
    result.create.mockRejectedValue(new MacosEgressHeadersError(instance, deleted, refused));
    Object.assign(result.command, {
      error: (message: string) => {
        throw new Error(message);
      },
    });
    return result;
  }

  it('passes on the error of an instance the SDK deleted', async () => {
    const { command } = failing(true);
    await expect(command.run()).rejects.toThrow(
      'Setting the egress headers failed: 400 refused\nDeleted macOS instance macos_test.',
    );
  });

  it('names an instance that is still running, and how to delete it', async () => {
    const { command } = failing(false);
    await expect(command.run()).rejects.toThrow(
      /^Setting the egress headers failed: 400 refused\nmacOS instance macos_test is running: .*\nDelete it with: lim macos delete macos_test$/,
    );
  });
});

test('--reuse-if-exists asks the guest to restore, which keeps a disk that already restored', async () => {
  const { command, guest, info } = setup({ 'snapshot-key': 'my-mac', 'reuse-if-exists': true });
  guest.restoreSnapshot.mockImplementation(async ({ onProgress }) => {
    const earlier = { phase: 'restored', key: 'my-mac' };
    onProgress?.(earlier);
    return earlier;
  });
  await command.run();
  expect(guest.restoreSnapshot).toHaveBeenCalledWith(expect.objectContaining({ key: 'my-mac' }));
  expect(info).toHaveBeenCalledWith(
    'Disk snapshot: this instance already restored my-mac; its disk is kept as it is.',
  );
});

test('installs named, linked and uploaded Mac apps over the guest client once ready, after the restore', async () => {
  const fs = await import('fs');
  const os = await import('os');
  const path = await import('path');
  const archive = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mac-app-')), 'Hello.app.zip');
  fs.writeFileSync(archive, 'zip');
  const { command, create, guest, getOrUpload, list } = setup({
    'snapshot-key': 'my-mac',
    'install-asset': ['preview/my-app/pr-12-macos'],
    'install-url': ['https://example.com/Helper.app.zip'],
    install: [archive],
    'launch-mode': 'ForegroundIfRunning',
  });
  const order: string[] = [];
  guest.restoreSnapshot.mockImplementation(
    async () => (order.push('restore'), { phase: 'restored', key: 'my-mac' }),
  );
  guest.installApp.mockImplementation(
    async (url: string) => (order.push(url), { bundleId: 'com.example.hello' }),
  );
  await command.run();
  // Each named app is checked before the create and resolved again just before its install.
  expect(list.mock.calls.map(([q]) => q.nameFilter)).toEqual([
    'preview/my-app/pr-12-macos',
    'preview/my-app/pr-12-macos',
    'Hello.app.zip',
  ]);
  expect(getOrUpload).toHaveBeenCalledWith({ path: archive, name: 'Hello.app.zip' });
  expect(create.mock.calls[0][0].spec).not.toHaveProperty('initialAssets');
  expect(order).toEqual([
    'restore',
    'https://storage.example/pr-12-macos.tar.gz',
    'https://example.com/Helper.app.zip',
    'https://storage.example/pr-12-macos.tar.gz',
  ]);
  expect(guest.installApp).toHaveBeenNthCalledWith(1, 'https://storage.example/pr-12-macos.tar.gz', {
    md5: 'abc',
    launchMode: 'ForegroundIfRunning',
  });
});

test('a failed install names the running instance', async () => {
  const { command, guest } = setup({ 'install-url': ['https://example.com/Bad.zip'] });
  guest.installApp.mockRejectedValue(new Error('the asset holds no macOS app'));
  Object.assign(command, {
    error: (message: string) => {
      throw new Error(message);
    },
  });
  await expect(command.run()).rejects.toThrow(
    /Installing https:\/\/example.com\/Bad.zip failed: the asset holds no macOS app\nmacOS instance macos_test is running: .*\nDelete it with: lim macos delete macos_test/,
  );
  expect(guest.disconnect).toHaveBeenCalled();
});

describe('macos create --open', () => {
  beforeEach(() => jest.mocked(openInBrowser).mockClear());

  it('opens the console URL once the instance is ready', async () => {
    const { command, info } = setup({ open: true });
    await command.run();
    expect(openInBrowser).toHaveBeenCalledWith('https://console.example/stream/macos_test');
    expect(info).toHaveBeenCalledWith('Opened the console in your browser.');
  });

  it('does not open the browser with --no-open', async () => {
    const { command } = setup({ open: false });
    await command.run();
    expect(openInBrowser).not.toHaveBeenCalled();
  });
});

describe('--proxy', () => {
  const recorded = (proxy?: string) => ({
    metadata: { id: 'macos_test', createdAt: '2026-11-26T10:00:00Z' },
    spec: { region: 'us-west2', ...(proxy && { proxy: { id: 'proxy_1', name: proxy, domains: ['*'] } }) },
    status: { state: 'ready', apiUrl: 'https://macos.example/v1/macos_test', token: 't' },
  });
  const failing = (flags: Record<string, unknown>) => {
    const made = setup(flags);
    Object.assign(made.command, {
      error: (message: string) => {
        throw new Error(message);
      },
    });
    return made;
  };

  test('names the proxy in the instance spec, apart from any tunnel', async () => {
    const { command, create } = setup({ proxy: 'residential' });
    create.mockResolvedValue(recorded('residential'));
    await command.run();
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ spec: { role: { permissions: [] }, proxy: 'residential' } }),
    );
  });

  test('a reused instance without the proxy is an error, not a success', async () => {
    const { command, create } = failing({ proxy: 'residential', 'reuse-if-exists': true });
    create.mockResolvedValue(recorded());
    await expect(command.run()).rejects.toThrow('macos_test uses no proxy, not residential');
  });

  test('a reused instance on a proxy nobody asked for is an error', async () => {
    const { command, create } = failing({ 'reuse-if-exists': true });
    create.mockResolvedValue(recorded('other'));
    await expect(command.run()).rejects.toThrow('macos_test uses proxy other, and none was asked for');
  });

  test('a reused instance on another proxy is an error that says how to replace it', async () => {
    const { command, create } = failing({ proxy: 'residential', 'reuse-if-exists': true });
    create.mockResolvedValue(recorded('other'));
    await expect(command.run()).rejects.toThrow(
      /uses proxy other, not residential[\s\S]*lim macos delete macos_test/,
    );
  });
});

test('--proxy and --tunnel cannot be combined', async () => {
  const parse = Parser.parse(['--proxy', 'residential', '--tunnel', 'staging'], { flags: MacosCreate.flags });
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
      metadata: { id: 'macos_test', createdAt: '2026-11-26T10:00:00Z' },
      spec: { region: 'eu-north1', residentialProxy: true },
      status: { state: 'ready', apiUrl: 'https://example/v1/macos_test', token: 't' },
    });
    await command.run();
    expect(list).toHaveBeenCalledWith({ organizationId: 'org_test' });
    expect(create.mock.calls[0][0].spec.proxy).toBe('limrun/residential');
  });

  test('stays a saved proxy that is itself named managed', async () => {
    const { command, create } = withSaved({ proxy: 'managed' }, ['managed']);
    create.mockResolvedValue({
      metadata: { id: 'macos_test', createdAt: '2026-11-26T10:00:00Z' },
      spec: { region: 'eu-north1', proxy: { id: 'proxy_1', name: 'managed', domains: ['example.com'] } },
      status: { state: 'ready', apiUrl: 'https://example/v1/macos_test', token: 't' },
    });
    await command.run();
    expect(create.mock.calls[0][0].spec.proxy).toBe('managed');
    expect(command.info).toHaveBeenCalledWith(expect.stringContaining('saved proxy named managed'));
  });
});

describe('--residential-proxy', () => {
  const made = (spec: Record<string, unknown>) => ({
    metadata: { id: 'macos_test', createdAt: '2026-11-26T10:00:00Z' },
    spec: { region: 'us-west2', ...spec },
    status: { state: 'ready', apiUrl: 'https://macos.example/v1/macos_test', token: 't' },
  });
  const failing = (flags: Record<string, unknown>) => {
    const test = setup(flags);
    Object.assign(test.command, {
      error: (message: string) => {
        throw new Error(message);
      },
    });
    return test;
  };

  // An API that predates the residential proxy ignores an unknown field, and refuses this value.
  test('asks for it as the proxy value an older API refuses', async () => {
    const { command, create } = setup({ 'residential-proxy': true });
    create.mockResolvedValue(made({ residentialProxy: true }));
    await command.run();
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ spec: { role: { permissions: [] }, proxy: 'limrun/residential' } }),
    );
  });

  test('a returned Mac that is not on it is an error, not a success', async () => {
    const direct = failing({ 'residential-proxy': true, 'reuse-if-exists': true });
    direct.create.mockResolvedValue(made({}));
    await expect(direct.command.run()).rejects.toThrow('macos_test uses no proxy, not the managed proxy');

    const own = failing({ 'residential-proxy': true });
    own.create.mockResolvedValue(made({ proxy: { id: 'proxy_1', name: 'mine', domains: ['*'] } }));
    await expect(own.command.run()).rejects.toThrow('uses proxy mine, not the managed proxy');
  });

  test('a returned Mac on it that nobody asked for is an error', async () => {
    const { command, create } = failing({ 'reuse-if-exists': true });
    create.mockResolvedValue(made({ residentialProxy: true }));
    await expect(command.run()).rejects.toThrow('uses the managed proxy, and none was asked for');
  });

  test.each([
    ['--proxy', 'mine'],
    ['--tunnel', 'staging'],
  ])('cannot be combined with %s', async (flag, value) => {
    const parse = Parser.parse(['--residential-proxy', flag, value], { flags: MacosCreate.flags });
    await expect(parse).rejects.toThrow(/cannot also be provided/);
  });
});
