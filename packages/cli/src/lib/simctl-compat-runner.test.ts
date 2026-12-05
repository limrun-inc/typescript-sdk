import fs from 'fs';
import os from 'os';
import path from 'path';
import { EventEmitter } from 'events';
import { NotFoundError, PermissionDeniedError } from '@limrun/api';
import type { IosInstance } from '@limrun/api/resources/ios-instances';
import type { DeviceDetails } from './simctl-compat';
import {
  SimctlCompat,
  certificatePem,
  deviceArgIndex,
  loadGivenDevices,
  simctlOwner,
  type GivenDevice,
  type SimctlCompatDeps,
} from './simctl-compat-runner';

const READY_ID = 'ios_euna_01h455vb4pex5vsknk084sn02q';
const READY_UDID = '01890A5D-AC96-774B-BCCE-B302099A8057';
const OTHER_ID = 'ios_euna_01m02anjqredzr42pcn8s8jx90';

function instance(id: string, state: IosInstance.Status['state'], displayName?: string): IosInstance {
  return {
    metadata: {
      id,
      createdAt: '2026-12-01T10:00:00Z',
      organizationId: 'org',
      ...(displayName ? { displayName } : {}),
    },
    spec: { region: 'eu-north1', inactivityTimeout: '3m' },
    status: { state, apiUrl: `https://${id}.example.test`, token: 'token' },
  };
}

function execution(code: number, stdout = '', stderr = '') {
  const emitter = new EventEmitter();
  process.nextTick(() => {
    if (stdout) emitter.emit('stdout', Buffer.from(stdout));
    if (stderr) emitter.emit('stderr', Buffer.from(stderr));
    emitter.emit('exit', code);
  });
  return emitter;
}

/**
 * Sets up the instances of the account. Those in owned, by default all, carry this simctl's owner
 * label; listRefused makes the credential unable to list instances, as a workload token without a
 * role is.
 */
function setup(
  instances: IosInstance[],
  {
    details = {},
    given = [],
    refused = [],
    owned = instances.map((i) => i.metadata.id),
    listRefused = false,
    ended = [],
  }: {
    details?: Record<string, DeviceDetails>;
    given?: GivenDevice[];
    refused?: string[];
    owned?: string[];
    listRefused?: boolean;
    ended?: string[];
  } = {},
) {
  const fetched = new Set<string>();
  const client = {
    deviceInfo: { udid: 'sim', model: 'iPhone 16 Pro', osVersion: '26.4', screenWidth: 1, screenHeight: 1 },
    simctl: jest.fn(() => execution(0, 'remote out\n')),
    syncApp: jest.fn(async () => ({})),
    screenshot: jest.fn(async () => ({ base64: Buffer.from('png-bytes').toString('base64') })),
    addCaCertificate: jest.fn(async () => ({ sha256: 'abc' })),
    pushFile: jest.fn(async (_local: string, name: string) => `/files/${name}`),
    deleteFile: jest.fn(async () => {}),
  };
  const lim = {
    iosInstances: {
      list: jest.fn(({ labelSelector }: { labelSelector: string }) => {
        if (listRefused) throw new PermissionDeniedError(403, undefined, 'denied', new Headers());
        const mine = labelSelector === 'simctl-owner=me' ? owned : [];
        return {
          async *[Symbol.asyncIterator]() {
            yield* instances.filter((i) => mine.includes(i.metadata.id));
          },
        };
      }),
      // A starting instance is ready by the second time it is fetched.
      get: jest.fn(async (id: string) => {
        if (refused.includes(id)) throw new PermissionDeniedError(403, undefined, 'denied', new Headers());
        const found = instances.find((i) => i.metadata.id === id);
        if (!found) throw new NotFoundError(404, undefined, 'not found', new Headers());
        if (!fetched.has(id)) {
          fetched.add(id);
          return found;
        }
        return { ...found, status: { ...found.status, state: 'ready' as const } };
      }),
      create: jest.fn(async (_body: unknown) => instance(OTHER_ID, 'ready', 'New')),
      delete: jest.fn(async (id: string) => {
        if (refused.includes(id)) throw new PermissionDeniedError(403, undefined, 'denied', new Headers());
      }),
    },
  };
  const cache = { ...details };
  const deps: SimctlCompatDeps = {
    connect: jest.fn(async () => ({ client: client as any, disconnect: jest.fn() })),
    owner: () => 'me',
    loadDetails: () => ({ ...cache }),
    writeDetails: (id, next) => {
      cache[id] = next;
    },
    removeDetails: (id) => {
      delete cache[id];
    },
    registerCreated: jest.fn(),
    forgetDeleted: jest.fn(),
    givenDevices: () => given,
    givenAlive: async (device) => !ended.includes(device.id),
    sleep: jest.fn(async () => {}),
  };
  const out = { stdout: '', stderr: '', stdin: Buffer.from('') };
  const compat = new SimctlCompat(
    lim as any,
    {
      stdout: (chunk) => {
        out.stdout += chunk.toString();
      },
      stderr: (chunk) => {
        out.stderr += chunk.toString();
      },
      readStdin: async () => out.stdin,
    },
    deps,
  );
  return { compat, client, lim, deps, out, saved: () => cache };
}

describe('SimctlCompat', () => {
  it('lists devices as JSON, asking each new simulator once for its model and version', async () => {
    const { compat, out, deps, saved } = setup([instance(READY_ID, 'ready', 'CI iPhone')]);
    expect(await compat.run(['list', 'devices', '--json'])).toBe(0);
    const json = JSON.parse(out.stdout);
    expect(json.devices['com.apple.CoreSimulator.SimRuntime.iOS-26-4']).toEqual([
      expect.objectContaining({ udid: READY_UDID, name: 'CI iPhone', state: 'Booted' }),
    ]);
    expect(saved()[READY_ID]).toEqual({ model: 'iPhone 16 Pro', osVersion: '26.4' });
    expect(deps.connect).toHaveBeenCalledTimes(1);
  });

  it("reuses remembered details and keeps those of devices it does not list, which may be another owner's", async () => {
    const { compat, deps, saved } = setup([instance(READY_ID, 'ready')], {
      details: {
        [READY_ID]: { model: 'iPhone 16 Pro', osVersion: '26.4' },
        [OTHER_ID]: { model: 'iPhone 16 Pro', osVersion: '26.4' },
      },
    });
    expect(await compat.run(['list'])).toBe(0);
    expect(deps.connect).not.toHaveBeenCalled();
    expect(Object.keys(saved()).sort()).toEqual([READY_ID, OTHER_ID].sort());
  });

  it('sees only the devices it created, by their owner label, never the rest of the account', async () => {
    const { compat, lim, out } = setup([instance(READY_ID, 'ready'), instance(OTHER_ID, 'ready')], {
      owned: [OTHER_ID],
    });
    expect(await compat.run(['list', 'devices'])).toBe(0);
    expect(lim.iosInstances.list).toHaveBeenCalledWith({
      labelSelector: 'simctl-owner=me',
      state: 'creating,assigned,ready,unknown',
    });
    expect(out.stdout).not.toContain(READY_UDID);
    expect(await compat.run(['listapps', READY_UDID])).toBe(148);
    expect(await compat.run(['delete', 'all'])).toBe(0);
    expect(lim.iosInstances.delete).toHaveBeenCalledTimes(1);
    expect(lim.iosInstances.delete).toHaveBeenCalledWith(OTHER_ID);
  });

  it('drives a given device with its own credentials when the API will not show it', async () => {
    const given = {
      id: READY_ID,
      apiUrl: 'https://given.example.test',
      token: 'given-token',
      name: 'iPhone 16',
    };
    const { compat, deps, out, saved } = setup([], {
      given: [given],
      refused: [READY_ID],
      listRefused: true,
    });
    expect(await compat.run(['list', 'devices'])).toBe(0);
    expect(out.stdout).toContain(`    iPhone 16 (${READY_UDID}) (Booted)`);
    expect(saved()[READY_ID]).toEqual({ model: 'iPhone 16 Pro', osVersion: '26.4' });
    expect(await compat.run(['listapps', 'booted'])).toBe(0);
    expect(deps.connect).toHaveBeenLastCalledWith({
      id: READY_ID,
      type: 'ios',
      apiUrl: 'https://given.example.test',
      token: 'given-token',
    });
    expect(await compat.run(['delete', READY_UDID])).toBe(1);
    expect(out.stderr).toContain('may use it but not delete it');
  });

  it('takes a given device the API shows from the API, with the given credentials', async () => {
    const given = { id: READY_ID, apiUrl: 'https://given.example.test', token: 'given-token' };
    const { compat, lim, deps } = setup([instance(READY_ID, 'ready', 'CI iPhone')], {
      owned: [],
      given: [given],
    });
    expect(await compat.run(['listapps', 'booted'])).toBe(0);
    expect(deps.connect).toHaveBeenLastCalledWith(expect.objectContaining({ token: 'given-token' }));
    expect(await compat.run(['delete', 'all'])).toBe(0);
    expect(lim.iosInstances.delete).toHaveBeenCalledWith(READY_ID);
  });

  it('keeps a given device outside the credential folders, which the API answers with 404', async () => {
    const given = {
      id: READY_ID,
      apiUrl: 'https://given.example.test',
      token: 'given-token',
      name: 'iPhone 16',
    };
    const { compat, lim, out } = setup([], { given: [given] });
    expect(await compat.run(['list', 'devices'])).toBe(0);
    expect(out.stdout).toContain(`    iPhone 16 (${READY_UDID}) (Booted)`);
    lim.iosInstances.delete.mockRejectedValue(new NotFoundError(404, undefined, 'not found', new Headers()));
    expect(await compat.run(['delete', READY_UDID])).toBe(1);
    expect(out.stderr).toContain('may use it but not delete it');
  });

  it('leaves out a given device that has ended, which the API also answers with 404', async () => {
    const given = { id: READY_ID, apiUrl: 'https://given.example.test', token: 'given-token' };
    const { compat, out } = setup([], { given: [given], ended: [READY_ID] });
    expect(await compat.run(['list', 'devices'])).toBe(0);
    expect(out.stdout).not.toContain(READY_UDID);
    expect(await compat.run(['delete', READY_UDID])).not.toBe(0);
  });

  it('leaves out a given device it cannot look up now', async () => {
    const given = { id: READY_ID, apiUrl: 'https://given.example.test', token: 'given-token' };
    const { compat, lim, out } = setup([], { given: [given] });
    lim.iosInstances.get.mockRejectedValue(new Error('upstream unavailable'));
    expect(await compat.run(['list', 'devices'])).toBe(0);
    expect(out.stdout).not.toContain(READY_UDID);
    expect(out.stderr).toContain('leaving out devices that cannot be looked up now');
  });

  it('hands a missing login to the CLI', async () => {
    const login = new PermissionDeniedError(
      403,
      { message: 'unauthenticated: log in' },
      'denied',
      new Headers(),
    );
    const listing = setup([instance(READY_ID, 'ready')]);
    listing.lim.iosInstances.list.mockImplementation(() => {
      throw login;
    });
    await expect(listing.compat.run(['list', 'devices'])).rejects.toBe(login);
    const creating = setup([]);
    creating.lim.iosInstances.create.mockRejectedValue(login);
    await expect(creating.compat.run(['create', 'x', 'iPhone 16 Pro'])).rejects.toBe(login);
  });

  it('deletes the devices it may when one cannot be deleted', async () => {
    const given = { id: READY_ID, apiUrl: 'https://given.example.test', token: 'given-token' };
    const { compat, lim, out } = setup([instance(OTHER_ID, 'ready')], {
      given: [given],
      refused: [READY_ID],
    });
    expect(await compat.run(['delete', 'all'])).toBe(1);
    expect(lim.iosInstances.delete).toHaveBeenCalledWith(OTHER_ID);
    expect(out.stderr).toContain('may use it but not delete it');
  });

  it('keeps a given device on its own credentials while waiting for it to boot', async () => {
    const given = { id: READY_ID, apiUrl: 'https://given.example.test', token: 'given-token' };
    const { compat, deps } = setup([instance(READY_ID, 'creating')], { owned: [], given: [given] });
    expect(await compat.run(['listapps', READY_UDID])).toBe(0);
    expect(deps.connect).toHaveBeenLastCalledWith(expect.objectContaining({ token: 'given-token' }));
  });

  it('creates an instance named after the device and prints only its UDID', async () => {
    const { compat, lim, out, deps, saved } = setup([]);
    expect(
      await compat.run([
        'create',
        'My Phone',
        'com.apple.CoreSimulator.SimDeviceType.iPhone-16-Pro',
        'com.apple.CoreSimulator.SimRuntime.iOS-27-0',
      ]),
    ).toBe(0);
    expect(lim.iosInstances.create).toHaveBeenCalledWith({
      wait: true,
      metadata: { displayName: 'My Phone', labels: { 'simctl-owner': 'me' } },
      spec: { model: 'iphone', clues: [{ kind: 'OSVersion', osVersion: '27' }] },
    });
    expect(deps.registerCreated).toHaveBeenCalled();
    expect(out.stdout).toMatch(/^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}\n$/);
    expect(saved()[OTHER_ID]).toMatchObject({
      requestedModel: 'iphone',
      requestedMajor: '27',
      model: 'iPhone 16 Pro',
    });
  });

  it('refuses an unknown device type in simctl style without creating anything', async () => {
    const { compat, lim, out } = setup([]);
    expect(await compat.run(['create', 'x', 'iPhone 3G'])).toBe(148);
    expect(out.stderr).toBe('Invalid device type: iPhone 3G\n');
    expect(lim.iosInstances.create).not.toHaveBeenCalled();
  });

  it('forwards a command to the device with its UDID replaced by booted', async () => {
    const { compat, client, out } = setup([instance(READY_ID, 'ready')]);
    expect(await compat.run(['launch', '--console-pty', READY_UDID.toLowerCase(), 'com.example.app'])).toBe(
      0,
    );
    expect(client.simctl).toHaveBeenCalledWith(['launch', '--console-pty', 'booted', 'com.example.app'], {});
    expect(out.stdout).toBe('remote out\n');
  });

  it('returns the remote exit status', async () => {
    const { compat, client, out } = setup([instance(READY_ID, 'ready')]);
    client.simctl.mockImplementation(() => execution(4, '', 'remote failure\n'));
    expect(await compat.run(['terminate', 'booted', 'com.example.app'])).toBe(4);
    expect(out.stderr).toBe('remote failure\n');
  });

  it('resolves booted only when exactly one device is booted', async () => {
    expect(await setup([]).compat.run(['listapps', 'booted'])).toBe(149);
    const two = setup([instance(READY_ID, 'ready'), instance(OTHER_ID, 'ready')]);
    expect(await two.compat.run(['listapps', 'booted'])).toBe(149);
    expect(two.out.stderr).toContain('2 devices are booted');
    const unknown = setup([instance(READY_ID, 'ready')]);
    expect(await unknown.compat.run(['listapps', '00000000-0000-0000-0000-000000000000'])).toBe(148);
    expect(unknown.out.stderr).toBe('Invalid device: 00000000-0000-0000-0000-000000000000\n');
  });

  it('uploads a push payload and removes the copy afterwards', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lim-simctl-test-'));
    try {
      const payload = path.join(dir, 'payload.json');
      fs.writeFileSync(payload, '{"aps":{}}');
      const { compat, client } = setup([instance(READY_ID, 'ready')]);
      expect(await compat.run(['push', READY_UDID, 'com.example.app', payload])).toBe(0);
      const remote = (client.simctl.mock.calls[0] as unknown as [string[]])[0];
      expect(remote.slice(0, 3)).toEqual(['push', 'booted', 'com.example.app']);
      expect(remote[3]).toMatch(/^\/files\/limrun-simctl-push-.*payload\.json$/);
      expect(client.deleteFile).toHaveBeenCalledWith(remote[3]!.slice('/files/'.length));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('sends pbcopy its standard input', async () => {
    const { compat, client, out } = setup([instance(READY_ID, 'ready')]);
    out.stdin = Buffer.from('hello');
    expect(await compat.run(['pbcopy', 'booted'])).toBe(0);
    expect(client.simctl).toHaveBeenCalledWith(['pbcopy', 'booted'], { stdin: Buffer.from('hello') });
  });

  it('installs through the folder sync without launching', async () => {
    const { compat, client } = setup([instance(READY_ID, 'ready')]);
    expect(await compat.run(['install', 'booted', __filename])).toBe(0);
    expect(client.syncApp).toHaveBeenCalledWith(__filename, {
      install: true,
      launchMode: 'None',
      watch: false,
    });
  });

  it('writes a full-size screenshot in the requested type', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lim-simctl-test-'));
    try {
      const file = path.join(dir, 'shot.jpg');
      const { compat, client } = setup([instance(READY_ID, 'ready')]);
      expect(await compat.run(['io', 'booted', 'screenshot', file])).toBe(0);
      expect(client.screenshot).toHaveBeenCalledWith({ format: 'jpeg', size: 'full' });
      expect(fs.readFileSync(file, 'utf8')).toBe('png-bytes');
      expect(await compat.run(['io', 'booted', 'screenshot', '--type=png', '--mask', 'black', file])).toBe(0);
      expect(client.screenshot).toHaveBeenLastCalledWith({ format: 'png', size: 'full' });
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('deletes instances and drops their local state', async () => {
    const { compat, lim, deps } = setup([instance(READY_ID, 'ready'), instance(OTHER_ID, 'creating')]);
    expect(await compat.run(['delete', 'all'])).toBe(0);
    expect(lim.iosInstances.delete).toHaveBeenCalledTimes(2);
    expect(deps.forgetDeleted).toHaveBeenCalledWith(OTHER_ID);
  });

  it('waits for a starting device to boot', async () => {
    const { compat, lim } = setup([instance(READY_ID, 'creating')]);
    expect(await compat.run(['boot', READY_UDID])).toBe(0);
    expect(lim.iosInstances.get).toHaveBeenCalledWith(READY_ID);
    expect(await compat.run(['shutdown', 'all'])).toBe(0);
  });

  it.each([
    ['erase', 'booted'],
    ['spawn', 'booted', 'ls'],
    ['io', 'booted', 'recordVideo', 'a.mp4'],
    ['clone'],
  ])('refuses unsupported %s with status 2', async (...args) => {
    const { compat, out } = setup([instance(READY_ID, 'ready')]);
    expect(await compat.run(args)).toBe(2);
    expect(out.stderr).toMatch(/^simctl: .+ is not supported on Limrun simulators\n$/);
  });

  it('prints usage without arguments', async () => {
    const { compat, out } = setup([]);
    expect(await compat.run([])).toBe(0);
    expect(out.stdout).toContain('usage: simctl');
  });
});

describe('device details', () => {
  it('asks a simulator again until it reports its OS version', async () => {
    const { compat, deps, saved } = setup([instance(READY_ID, 'ready')], {
      details: { [READY_ID]: { model: 'iPhone 16 Pro' } },
    });
    expect(await compat.run(['list', 'devices'])).toBe(0);
    expect(deps.connect).toHaveBeenCalledTimes(1);
    expect(saved()[READY_ID]).toMatchObject({ model: 'iPhone 16 Pro', osVersion: '26.4' });
  });
});

describe('owner', () => {
  it('takes LIM_SIMCTL_OWNER, else makes one ID for the machine and keeps it', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lim-simctl-test-'));
    const saved = process.env.LIM_SIMCTL_OWNER;
    try {
      process.env.LIM_SIMCTL_OWNER = 'xcode_eu_abc';
      expect(simctlOwner(dir)).toBe('xcode_eu_abc');
      delete process.env.LIM_SIMCTL_OWNER;
      const made = simctlOwner(dir);
      expect(made).toMatch(/^machine-[0-9a-f]{24}$/);
      expect(simctlOwner(dir)).toBe(made);
    } finally {
      if (saved === undefined) delete process.env.LIM_SIMCTL_OWNER;
      else process.env.LIM_SIMCTL_OWNER = saved;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('given devices', () => {
  it('reads valid entries and gives none without a file', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lim-simctl-test-'));
    try {
      const file = path.join(dir, 'devices.json');
      expect(loadGivenDevices(file)).toEqual([]);
      expect(loadGivenDevices(undefined)).toEqual([]);
      const valid = { id: READY_ID, apiUrl: 'https://a.example.test', token: 't' };
      fs.writeFileSync(
        file,
        JSON.stringify({ devices: [valid, { id: 'android_x', apiUrl: 'u', token: 't' }, { id: OTHER_ID }] }),
      );
      expect(loadGivenDevices(file)).toEqual([valid]);
      fs.writeFileSync(file, '{');
      expect(() => loadGivenDevices(file)).toThrow(/Unable to read LIM_SIMCTL_DEVICES_FILE/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('helpers', () => {
  it('finds the device argument after options', () => {
    expect(deviceArgIndex(['--console', '-w', 'booted', 'x'])).toBe(2);
    expect(deviceArgIndex(['-v'])).toBe(-1);
    expect(deviceArgIndex(['--disabled-jobs', 'com.apple.x', 'booted'], new Set(['--disabled-jobs']))).toBe(
      2,
    );
  });

  it('wraps a DER certificate as PEM and keeps PEM as is', () => {
    const pem = '-----BEGIN CERTIFICATE-----\nAAAA\n-----END CERTIFICATE-----\n';
    expect(certificatePem(Buffer.from(pem))).toBe(pem);
    expect(certificatePem(Buffer.from([1, 2, 3]))).toBe(
      '-----BEGIN CERTIFICATE-----\nAQID\n-----END CERTIFICATE-----\n',
    );
  });
});
