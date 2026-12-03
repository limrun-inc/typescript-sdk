import MacosCreate from './create';
import { openInBrowser } from '../../lib/browser';
import { egressHeaderRetry } from '../../lib/macos-egress-headers';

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
    setEgressHeaders: jest.fn(async (set: Record<string, unknown>) => ({
      headers: {},
      headersFromSecret: {},
      ...set,
    })),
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

test('--snapshot-key grants the asset permissions and restores once the instance is ready', async () => {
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
      },
    }),
  );
  expect(guest.restoreSnapshot).toHaveBeenCalledWith(expect.objectContaining({ key: 'my-mac' }));
  expect(info).toHaveBeenCalledWith(expect.stringMatching(/^Disk snapshot: restored my-mac in \d+s\.$/));
});

test('--snapshot-restore-keys restores from those names in order', async () => {
  const { command, guest } = setup({ 'snapshot-key': 'pr-51', 'snapshot-restore-keys': 'pr-51,main' });
  await command.run();
  expect(guest.restoreSnapshot).toHaveBeenCalledWith(
    expect.objectContaining({ key: 'pr-51', restoreKeys: ['pr-51', 'main'] }),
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

test('the egress set is sent to the ready instance in one call, never put in the create request', async () => {
  const { command, create, guest } = setup({
    'egress-domain': ['api.example.com', '*.example.net'],
    'egress-header': ['X-Run-Id: run-4812', 'X-Team: mobile'],
    'egress-header-from-secret': ['Authorization=api-key'],
  });
  keepParsedFlags(command);
  await command.run();
  expect(create.mock.calls[0][0].spec).toEqual({ role: { permissions: ['secret:name/api-key:read'] } });
  expect(JSON.stringify(create.mock.calls[0][0])).not.toContain('run-4812');
  expect(guest.setEgressHeaders).toHaveBeenCalledTimes(1);
  expect(guest.setEgressHeaders).toHaveBeenCalledWith({
    domains: ['api.example.com', '*.example.net'],
    headers: { 'X-Run-Id': 'run-4812', 'X-Team': 'mobile' },
    headersFromSecret: { Authorization: 'name/api-key' },
  });
  expect(guest.disconnect).toHaveBeenCalled();
});

test('sets the egress headers before restoring a snapshot or installing apps', async () => {
  const { command, guest } = setup({
    'snapshot-key': 'my-mac',
    'install-url': ['https://example.com/Helper.app.zip'],
    'egress-domain': ['api.example.com'],
    'egress-header': ['X-Run-Id: run-4812'],
  });
  const order: string[] = [];
  guest.setEgressHeaders.mockImplementation(
    async () => (order.push('headers'), { domains: [], headers: {}, headersFromSecret: {} }),
  );
  guest.restoreSnapshot.mockImplementation(
    async () => (order.push('restore'), { phase: 'restored', key: 'my-mac' }),
  );
  guest.installApp.mockImplementation(async () => (order.push('install'), { bundleId: 'com.example.hello' }));
  await command.run();
  expect(order).toEqual(['headers', 'restore', 'install']);
});

test('--egress-domain alone is sent to the ready instance', async () => {
  const { command, create, guest } = setup({ 'egress-domain': ['api.example.com'] });
  await command.run();
  expect(create.mock.calls[0][0].spec).toEqual({ role: { permissions: [] } });
  expect(guest.setEgressHeaders).toHaveBeenCalledWith({ domains: ['api.example.com'] });
});

test('without --egress-domain, sends no egress set and adds no label', async () => {
  const { command, create, createClient } = setup({ label: ['env=dev'] });
  await command.run();
  expect(create.mock.calls[0][0].metadata).toEqual({ labels: { env: 'dev' } });
  expect(createClient).not.toHaveBeenCalled();
});

describe('the egress-headers label', () => {
  async function labelFor(flags: Record<string, unknown>) {
    const { command, create } = setup({ label: ['env=dev'], 'egress-domain': ['api.example.com'], ...flags });
    await command.run();
    return create.mock.calls[0][0].metadata.labels as Record<string, string>;
  }

  it('joins --label, so --reuse-if-exists only returns an instance with the same egress settings', async () => {
    const { command, create, guest } = setup({
      'reuse-if-exists': true,
      label: ['env=dev'],
      'egress-domain': ['api.example.com'],
      'egress-header': ['X-Run-Id: run-4812'],
    });
    await command.run();
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        reuseIfExists: true,
        metadata: { labels: { env: 'dev', 'egress-headers': expect.stringMatching(/^[0-9a-f]{16}$/) } },
      }),
    );
    // A reused instance is sent the set again; it replaces the whole set, so this changes nothing.
    expect(guest.setEgressHeaders).toHaveBeenCalledWith({
      domains: ['api.example.com'],
      headers: { 'X-Run-Id': 'run-4812' },
    });
  });

  it('changes with the domains, the header names and the secret references', async () => {
    const base = (await labelFor({ 'egress-header': ['X-Run-Id: 1'] }))['egress-headers'];
    for (const flags of [
      { 'egress-domain': ['api.example.org'], 'egress-header': ['X-Run-Id: 1'] },
      { 'egress-header': ['X-Other: 1'] },
      { 'egress-header': ['X-Run-Id: 1'], 'egress-header-from-secret': ['Authorization=api-key'] },
    ]) {
      expect((await labelFor(flags))['egress-headers']).not.toBe(base);
    }
    const secret = (await labelFor({ 'egress-header-from-secret': ['Authorization=api-key'] }))[
      'egress-headers'
    ];
    expect(
      (await labelFor({ 'egress-header-from-secret': ['Authorization=other-key'] }))['egress-headers'],
    ).not.toBe(secret);
  });

  it('leaves out header values, and the order and case of names', async () => {
    const base = (await labelFor({ 'egress-header': ['X-Run-Id: 1', 'X-Team: a'] }))['egress-headers'];
    expect(
      (
        await labelFor({
          'egress-domain': ['API.example.com'],
          'egress-header': ['x-team: b', 'X-Run-Id: 2'],
        })
      )['egress-headers'],
    ).toBe(base);
  });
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

describe('when setting the egress headers fails', () => {
  const delays = egressHeaderRetry.delaysMs;
  beforeEach(() => (egressHeaderRetry.delaysMs = [0, 0, 0]));
  afterEach(() => (egressHeaderRetry.delaysMs = delays));

  const failure = (status: number | undefined, message: string) =>
    Object.assign(new Error(message), status === undefined ? {} : { status });

  function failing(flags: Record<string, unknown> = {}) {
    const result = setup({
      'egress-domain': ['api.example.com'],
      'egress-header': ['X-Run-Id: run-4812'],
      ...flags,
    });
    Object.assign(result.command, {
      error: (message: string) => {
        throw new Error(message);
      },
    });
    return result;
  }

  it('retries a 502, another 5xx and a network error, then goes on', async () => {
    const { command, guest, del, info } = failing();
    guest.setEgressHeaders
      .mockRejectedValueOnce(failure(502, 'Setting the egress headers failed: 502 secret read timed out'))
      .mockRejectedValueOnce(failure(500, 'Setting the egress headers failed: 500 boom'))
      .mockRejectedValueOnce(failure(undefined, 'fetch failed'));
    await command.run();
    expect(guest.setEgressHeaders).toHaveBeenCalledTimes(4);
    expect(info).toHaveBeenCalledWith(
      'Setting the egress headers failed (Setting the egress headers failed: 502 secret read timed out); retrying in 0s.',
    );
    expect(del).not.toHaveBeenCalled();
  });

  it('deletes the instance on a refused set, without retrying', async () => {
    const { command, guest, del } = failing();
    guest.setEgressHeaders.mockRejectedValue(
      failure(400, 'Setting the egress headers failed: 400 X-Run-Id is both a value and a secret'),
    );
    await expect(command.run()).rejects.toThrow(
      'Setting the egress headers failed: Setting the egress headers failed: 400 X-Run-Id is both a value and a secret\n' +
        'Deleted macOS instance macos_test.',
    );
    expect(guest.setEgressHeaders).toHaveBeenCalledTimes(1);
    expect(del).toHaveBeenCalledWith('macos_test');
    expect(guest.disconnect).toHaveBeenCalled();
  });

  it('deletes the instance on a 503, a secret that can never be read, without retrying', async () => {
    const { command, guest, del } = failing();
    guest.setEgressHeaders.mockRejectedValue(
      failure(503, 'Setting the egress headers failed: 503 no secret'),
    );
    await expect(command.run()).rejects.toThrow('Deleted macOS instance macos_test.');
    expect(guest.setEgressHeaders).toHaveBeenCalledTimes(1);
    expect(del).toHaveBeenCalledWith('macos_test');
  });

  it('deletes the instance once the retries run out', async () => {
    const { command, guest, del } = failing();
    guest.setEgressHeaders.mockRejectedValue(failure(502, 'Setting the egress headers failed: 502 timeout'));
    await expect(command.run()).rejects.toThrow('Deleted macOS instance macos_test.');
    expect(guest.setEgressHeaders).toHaveBeenCalledTimes(4);
    expect(del).toHaveBeenCalledWith('macos_test');
  });

  it('keeps an instance --reuse-if-exists may have returned, and names it', async () => {
    const { command, guest, del } = failing({ 'reuse-if-exists': true, label: ['env=dev'] });
    guest.setEgressHeaders.mockRejectedValue(failure(400, 'Setting the egress headers failed: 400 refused'));
    await expect(command.run()).rejects.toThrow(
      /Setting the egress headers failed: .*400 refused\nmacOS instance macos_test is running: .*\nDelete it with: lim macos delete macos_test/,
    );
    expect(del).not.toHaveBeenCalled();
  });

  it('names the running instance when deleting it fails too', async () => {
    const { command, guest, del } = failing();
    guest.setEgressHeaders.mockRejectedValue(failure(400, 'Setting the egress headers failed: 400 refused'));
    del.mockRejectedValue(new Error('network down'));
    await expect(command.run()).rejects.toThrow(/macOS instance macos_test is running/);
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
