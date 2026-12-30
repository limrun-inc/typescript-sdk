import type { IosInstance } from '@limrun/api/resources/ios-instances';
import { IOS_MODELS, IOS_MODEL_DEVICES, IOS_OS_VERSIONS } from './ios-device-selection';
import {
  SimctlCompatError,
  deviceTypeForModelName,
  listJson,
  listText,
  listedRuntimes,
  modelForDeviceType,
  normalizeOsVersion,
  parseCreateArgs,
  parseListArgs,
  parseRuntimeArg,
  simDevice,
} from './simctl-compat';

function instance(id: string, state: IosInstance.Status['state'], displayName?: string): IosInstance {
  return {
    metadata: {
      id,
      createdAt: '2026-12-01T10:00:00Z',
      organizationId: 'org',
      ...(displayName ? { displayName } : {}),
    },
    spec: { region: 'eu-north1', inactivityTimeout: '3m' },
    status: { state },
  };
}

const ready = instance('ios_euna_01h455vb4pex5vsknk084sn02q', 'ready', 'CI iPhone');
const creating = instance('ios_euna_01m02anjqredzr42pcn8s8jx90', 'creating');

describe('model table', () => {
  it('covers every model and only versions the version flag accepts', () => {
    expect(IOS_MODELS).toEqual(Object.keys(IOS_MODEL_DEVICES));
    for (const device of Object.values(IOS_MODEL_DEVICES)) {
      expect(device.identifier).toMatch(/^com\.apple\.CoreSimulator\.SimDeviceType\./);
      for (const major of device.osVersions) expect(IOS_OS_VERSIONS).toContain(major);
    }
  });

  it('maps device type identifiers, names and model names back to models', () => {
    expect(modelForDeviceType('com.apple.CoreSimulator.SimDeviceType.iPhone-16-Pro')).toBe('iphone');
    expect(modelForDeviceType('iPhone SE (3rd generation)')).toBe('iphone-se');
    expect(modelForDeviceType('ipad-pro-13')).toBe('ipad-pro-13');
    expect(modelForDeviceType('com.apple.CoreSimulator.SimDeviceType.iPhone-15')).toBeUndefined();
  });

  it('builds an identifier for a model name outside the table', () => {
    expect(deviceTypeForModelName('iPhone 17 Pro', '27')).toMatchObject({
      identifier: 'com.apple.CoreSimulator.SimDeviceType.iPhone-17-Pro',
      productFamily: 'iPhone',
      platform: 'iOS',
    });
    expect(deviceTypeForModelName('Apple Watch Ultra 3 (49mm)', '26')).toMatchObject({
      identifier: 'com.apple.CoreSimulator.SimDeviceType.Apple-Watch-Ultra-3-49mm',
      productFamily: 'Apple Watch',
      platform: 'watchOS',
    });
  });
});

describe('runtimes', () => {
  it('normalizes OS versions to major.minor', () => {
    expect(normalizeOsVersion('26.4.1')).toBe('26.4');
    expect(normalizeOsVersion('27')).toBe('27.0');
    expect(normalizeOsVersion(undefined)).toBeUndefined();
  });

  it.each([
    ['com.apple.CoreSimulator.SimRuntime.iOS-26-0', { platform: 'iOS', major: '26' }],
    ['iOS26.0', { platform: 'iOS', major: '26' }],
    ['iOS 26.4', { platform: 'iOS', major: '26' }],
    ['ios 27', { platform: 'iOS', major: '27' }],
    ['com.apple.CoreSimulator.SimRuntime.watchOS-26-1', { platform: 'watchOS', major: '26' }],
    ['tvOS 26.0', undefined],
    ['26.0', undefined],
  ])('parses runtime %s', (text, expected) => {
    expect(parseRuntimeArg(text)).toEqual(expected);
  });

  it('lists every supported major, at the versions devices run', () => {
    const device = simDevice(ready, { model: 'iPhone 16 Pro', osVersion: '26.4' });
    const runtimes = listedRuntimes([device]).map(({ runtime }) => runtime.identifier);
    expect(runtimes).toEqual([
      'com.apple.CoreSimulator.SimRuntime.iOS-18-0',
      'com.apple.CoreSimulator.SimRuntime.iOS-26-4',
      'com.apple.CoreSimulator.SimRuntime.iOS-27-0',
      'com.apple.CoreSimulator.SimRuntime.watchOS-26-0',
    ]);
    const ios18 = listedRuntimes([])[0]!;
    expect(ios18.deviceTypes.map((type) => type.name)).toEqual(['iPhone 16 Pro']);
  });
});

describe('devices', () => {
  it('shows a ready instance as booted, under the runtime its simulator reports', () => {
    expect(simDevice(ready, { model: 'iPad Pro 11-inch (M4)', osVersion: '27.1' })).toMatchObject({
      udid: '01890A5D-AC96-774B-BCCE-B302099A8057',
      name: 'CI iPhone',
      state: 'Booted',
      runtime: { identifier: 'com.apple.CoreSimulator.SimRuntime.iOS-27-1', name: 'iOS 27.1' },
      deviceType: { identifier: 'com.apple.CoreSimulator.SimDeviceType.iPad-Pro-11-inch-M4-8GB' },
    });
  });

  it('shows what a create asked for until the simulator reports', () => {
    expect(simDevice(creating, { requestedModel: 'iphone-se' })).toMatchObject({
      name: 'ios_euna_01m02anjqredzr42pcn8s8jx90',
      state: 'Creating',
      runtime: { identifier: 'com.apple.CoreSimulator.SimRuntime.iOS-27-0' },
      deviceType: { name: 'iPhone SE (3rd generation)' },
    });
    expect(simDevice(creating, undefined).runtime.identifier).toBe(
      'com.apple.CoreSimulator.SimRuntime.iOS-26-0',
    );
    expect(simDevice(creating, { requestedModel: 'watch' }).runtime.identifier).toBe(
      'com.apple.CoreSimulator.SimRuntime.watchOS-26-0',
    );
  });

  it('prefers the instance name to the ID when there is no display name', () => {
    const named = instance('ios_euna_01m02anjqredzr42pcn8s8jx90', 'ready');
    (named.metadata as { name?: string }).name = 'team/ci-phone';
    expect(simDevice(named, undefined).name).toBe('team/ci-phone');
  });
});

describe('list', () => {
  const devices = [
    simDevice(ready, { model: 'iPhone 16 Pro', osVersion: '26.4' }),
    simDevice(creating, { requestedModel: 'iphone', requestedMajor: '27' }),
  ];

  it('parses simctl list arguments', () => {
    expect(parseListArgs([])).toEqual({ json: false });
    expect(parseListArgs(['devices', '-j'])).toEqual({ kind: 'devices', json: true });
    expect(parseListArgs(['--json', 'devices', 'available'])).toEqual({ kind: 'devices', json: true });
    expect(parseListArgs(['devices', 'booted'])).toEqual({ kind: 'devices', json: false, search: 'booted' });
    expect(parseListArgs(['iPhone'])).toEqual({ json: false, search: 'iPhone' });
    expect(() => parseListArgs(['--bogus'])).toThrow(SimctlCompatError);
  });

  it('prints devices JSON keyed by runtime, with every runtime present', () => {
    const json = listJson(devices, { kind: 'devices', json: true }) as {
      devices: Record<string, Record<string, unknown>[]>;
    };
    expect(Object.keys(json)).toEqual(['devices']);
    expect(Object.keys(json.devices)).toEqual([
      'com.apple.CoreSimulator.SimRuntime.iOS-18-0',
      'com.apple.CoreSimulator.SimRuntime.iOS-26-4',
      'com.apple.CoreSimulator.SimRuntime.iOS-27-0',
      'com.apple.CoreSimulator.SimRuntime.watchOS-26-0',
    ]);
    expect(json.devices['com.apple.CoreSimulator.SimRuntime.iOS-26-4']).toEqual([
      {
        lastBootedAt: '2026-12-01T10:00:00Z',
        dataPath: '',
        dataPathSize: 0,
        logPath: '',
        udid: '01890A5D-AC96-774B-BCCE-B302099A8057',
        isAvailable: true,
        logPathSize: 0,
        deviceTypeIdentifier: 'com.apple.CoreSimulator.SimDeviceType.iPhone-16-Pro',
        state: 'Booted',
        name: 'CI iPhone',
      },
    ]);
    expect(json.devices['com.apple.CoreSimulator.SimRuntime.iOS-27-0']).toEqual([
      expect.objectContaining({ state: 'Creating', name: 'ios_euna_01m02anjqredzr42pcn8s8jx90' }),
    ]);
  });

  it('drops runtimes a search leaves empty', () => {
    const json = listJson(devices, { kind: 'devices', json: true, search: 'booted' }) as {
      devices: Record<string, unknown[]>;
    };
    expect(Object.keys(json.devices)).toEqual(['com.apple.CoreSimulator.SimRuntime.iOS-26-4']);
  });

  it('prints runtimes and device types JSON in simctl shapes', () => {
    const json = listJson(devices, { json: true }) as {
      runtimes: Record<string, unknown>[];
      devicetypes: Record<string, unknown>[];
      pairs: unknown;
    };
    expect(json.pairs).toEqual({});
    expect(json.runtimes[1]).toEqual({
      isAvailable: true,
      version: '26.4',
      isInternal: false,
      buildversion: '',
      supportedArchitectures: ['arm64'],
      supportedDeviceTypes: [
        {
          bundlePath: '',
          name: 'iPhone 16 Pro',
          identifier: 'com.apple.CoreSimulator.SimDeviceType.iPhone-16-Pro',
          productFamily: 'iPhone',
        },
        {
          bundlePath: '',
          name: 'iPad Pro 11-inch (M4)',
          identifier: 'com.apple.CoreSimulator.SimDeviceType.iPad-Pro-11-inch-M4-8GB',
          productFamily: 'iPad',
        },
      ],
      identifier: 'com.apple.CoreSimulator.SimRuntime.iOS-26-4',
      platform: 'iOS',
      bundlePath: '',
      runtimeRoot: '',
      name: 'iOS 26.4',
    });
    expect(json.devicetypes[0]).toEqual({
      productFamily: 'iPhone',
      bundlePath: '',
      maxRuntimeVersion: 4294967295,
      maxRuntimeVersionString: '65535.255.255',
      identifier: 'com.apple.CoreSimulator.SimDeviceType.iPhone-16-Pro',
      minRuntimeVersionString: '18.0.0',
      minRuntimeVersion: 18 * 65536,
      name: 'iPhone 16 Pro',
    });
    expect(json.devicetypes).toHaveLength(IOS_MODELS.length);
  });

  it('prints every section in simctl text format', () => {
    const text = listText(devices, { json: false });
    expect(text).toContain(
      '== Device Types ==\niPhone 16 Pro (com.apple.CoreSimulator.SimDeviceType.iPhone-16-Pro)\n',
    );
    expect(text).toContain('== Runtimes ==\niOS 18.0 (18.0) - com.apple.CoreSimulator.SimRuntime.iOS-18-0\n');
    expect(text).toContain(
      '-- iOS 26.4 --\n    CI iPhone (01890A5D-AC96-774B-BCCE-B302099A8057) (Booted)\n-- iOS 27.0 --\n',
    );
    expect(text.endsWith('== Device Pairs ==\n')).toBe(true);
  });
});

describe('create arguments', () => {
  it('maps a device type and runtime to a model and major version', () => {
    expect(
      parseCreateArgs([
        'CI iPhone',
        'com.apple.CoreSimulator.SimDeviceType.iPhone-16-Pro',
        'com.apple.CoreSimulator.SimRuntime.iOS-26-0',
      ]),
    ).toEqual({ name: 'CI iPhone', model: 'iphone', osVersion: '26' });
    expect(parseCreateArgs(['Pad', 'iPad Pro 13-inch (M4)', 'iOS27.1'])).toEqual({
      name: 'Pad',
      model: 'ipad-pro-13',
      osVersion: '27',
    });
    expect(parseCreateArgs(['Phone', 'iPhone 16 Pro'])).toEqual({ name: 'Phone', model: 'iphone' });
  });

  it.each([
    [['x', 'com.apple.CoreSimulator.SimDeviceType.iPhone-15'], 'Invalid device type: '],
    [['x', 'iPhone 16 Pro', 'tvOS 26.0'], 'Invalid runtime: tvOS 26.0'],
    [['x', 'iPhone SE (3rd generation)', 'iOS 26.0'], 'Incompatible device: iPhone SE (3rd generation)'],
    [['x', 'iPhone 16 Pro', 'watchOS 26.0'], 'Incompatible device'],
  ])('refuses %j', (args, message) => {
    expect(() => parseCreateArgs(args)).toThrow(message);
    try {
      parseCreateArgs(args);
    } catch (err) {
      expect((err as SimctlCompatError).exitCode).not.toBe(0);
    }
  });

  it('refuses a missing device type', () => {
    expect(() => parseCreateArgs(['only-name'])).toThrow('Usage: simctl create');
  });
});
