/**
 * The pure half of `lim ios simctl --compat`: how Limrun iOS instances look as simctl devices,
 * runtimes and device types, how simctl's list and create arguments parse, and how list output
 * renders. The command half, which calls the API and the instances, is simctl-compat-runner.ts.
 */
import type { IosInstance } from '@limrun/api/resources/ios-instances';
import { IOS_MODEL_DEVICES, type IosModel, type IosModelDevice } from './ios-device-selection';
import { instanceUdid } from './simulator-udid';

/** A simctl failure: the message goes to standard error and the code becomes the exit status. */
export class SimctlCompatError extends Error {
  constructor(
    message: string,
    readonly exitCode: number,
  ) {
    super(message);
  }
}

/**
 * Exit statuses simctl uses. Its errors carry CoreSimulator codes and the process exits with the
 * low byte: 404 (no such device) exits 148 and 405 (wrong state, including no booted device) 149.
 */
export const SIMCTL_EXIT = {
  failure: 1,
  /** Usage errors and the subcommands Limrun simulators do not support. */
  unsupported: 2,
  notFound: 148,
  invalidState: 149,
} as const;

export function unsupported(subcommand: string): SimctlCompatError {
  return new SimctlCompatError(
    `simctl: ${subcommand} is not supported on Limrun simulators`,
    SIMCTL_EXIT.unsupported,
  );
}

export type SimPlatform = IosModelDevice['platform'];

export type SimRuntime = {
  /** com.apple.CoreSimulator.SimRuntime.iOS-26-4 */
  identifier: string;
  /** iOS 26.4 */
  name: string;
  /** 26.4 */
  version: string;
  platform: SimPlatform;
};

export type SimDeviceType = {
  identifier: string;
  name: string;
  productFamily: string;
  platform: SimPlatform;
  /** The oldest major version this type runs on Limrun. */
  minMajor: string;
  /** The majors this type runs on Limrun; empty for a type only seen on a running instance. */
  osVersions: string[];
};

export type SimState = 'Booted' | 'Booting' | 'Creating' | 'Shutting Down';

export type SimDevice = {
  udid: string;
  name: string;
  state: SimState;
  runtime: SimRuntime;
  deviceType: SimDeviceType;
  instance: IosInstance;
};

/**
 * What the simulator of an instance reports about itself: the device type name (`iPhone 16 Pro`)
 * and the OS version (`26.4`). `requestedModel` and `requestedMajor` record what a compat create
 * asked for, to show until the simulator reports.
 */
export type DeviceDetails = {
  model?: string;
  osVersion?: string;
  requestedModel?: IosModel;
  requestedMajor?: string;
};

const RUNTIME_PREFIX = 'com.apple.CoreSimulator.SimRuntime.';
const DEVICE_TYPE_PREFIX = 'com.apple.CoreSimulator.SimDeviceType.';

/** `26.4.1`, `26`, `iOS 26.4` -> `26.4`; undefined without a version number. */
export function normalizeOsVersion(raw: string | undefined): string | undefined {
  const match = raw?.match(/(\d+)(?:\.(\d+))?/);
  if (!match) return undefined;
  return `${match[1]}.${match[2] ?? '0'}`;
}

export function runtimeFor(platform: SimPlatform, version: string): SimRuntime {
  const [major, minor = '0'] = version.split('.');
  return {
    identifier: `${RUNTIME_PREFIX}${platform}-${major}-${minor}`,
    name: `${platform} ${major}.${minor}`,
    version: `${major}.${minor}`,
    platform,
  };
}

function deviceTypeFromModel(device: IosModelDevice): SimDeviceType {
  return {
    identifier: device.identifier,
    name: device.name,
    productFamily: device.productFamily,
    platform: device.platform,
    minMajor: device.osVersions[0]!,
    osVersions: device.osVersions,
  };
}

/** The device types of every Limrun model. */
export function knownDeviceTypes(): SimDeviceType[] {
  return Object.values(IOS_MODEL_DEVICES).map(deviceTypeFromModel);
}

/**
 * The device type for the model name a simulator reports. A name outside the model table gets an
 * identifier built the way CoreSimulator builds most of them, from the words of the name.
 */
export function deviceTypeForModelName(name: string, major: string | undefined): SimDeviceType {
  const known = Object.values(IOS_MODEL_DEVICES).find((device) => device.name === name);
  if (known) return deviceTypeFromModel(known);
  const platform: SimPlatform = name.startsWith('Apple Watch') ? 'watchOS' : 'iOS';
  return {
    identifier: DEVICE_TYPE_PREFIX + name.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, ''),
    name,
    productFamily:
      name.startsWith('iPad') ? 'iPad'
      : platform === 'watchOS' ? 'Apple Watch'
      : 'iPhone',
    platform,
    minMajor: major ?? '0',
    osVersions: [],
  };
}

/** The major a create without a runtime gets: 26 where the model runs it, else its newest. */
function defaultMajor(device: IosModelDevice): string {
  return device.osVersions.includes('26') ? '26' : device.osVersions[device.osVersions.length - 1]!;
}

function simState(state: IosInstance.Status['state']): SimState {
  switch (state) {
    case 'ready':
      return 'Booted';
    case 'creating':
    case 'unknown':
      return 'Creating';
    case 'terminating':
    case 'terminated':
      return 'Shutting Down';
    default:
      return 'Booting';
  }
}

/** The name simctl shows: the display name, then the instance name, then the ID. */
export function deviceName(instance: IosInstance): string {
  const metadata = instance.metadata as IosInstance.Metadata & { name?: string };
  return metadata.displayName || metadata.name || metadata.id;
}

/**
 * The device an instance appears as. Without details from its simulator, it shows what its create
 * asked for, or the default model and OS version.
 */
export function simDevice(instance: IosInstance, details: DeviceDetails | undefined): SimDevice {
  const requested = IOS_MODEL_DEVICES[details?.requestedModel ?? 'iphone'];
  const version =
    normalizeOsVersion(details?.osVersion) ?? `${details?.requestedMajor ?? defaultMajor(requested)}.0`;
  const major = version.split('.')[0];
  const deviceType =
    details?.model ? deviceTypeForModelName(details.model, major) : deviceTypeFromModel(requested);
  return {
    udid: instanceUdid(instance.metadata.id),
    name: deviceName(instance),
    state: simState(instance.status.state),
    runtime: runtimeFor(deviceType.platform, version),
    deviceType,
    instance,
  };
}

/**
 * The runtimes to list: every platform and major some model runs, at each version a device runs
 * it, or at `<major>.0` while no device does. Each carries the device types that run it.
 */
export function listedRuntimes(
  devices: SimDevice[],
): { runtime: SimRuntime; deviceTypes: SimDeviceType[] }[] {
  const types = listedDeviceTypes(devices);
  const majors = new Map<string, { platform: SimPlatform; major: string }>();
  for (const type of types) {
    for (const major of type.osVersions)
      majors.set(`${type.platform}-${major}`, { platform: type.platform, major });
  }
  const runtimes = new Map<string, SimRuntime>();
  for (const device of devices) runtimes.set(device.runtime.identifier, device.runtime);
  for (const { platform, major } of majors.values()) {
    const running = [...runtimes.values()].some(
      (runtime) => runtime.platform === platform && runtime.version.split('.')[0] === major,
    );
    if (!running) {
      const runtime = runtimeFor(platform, `${major}.0`);
      runtimes.set(runtime.identifier, runtime);
    }
  }
  return [...runtimes.values()].sort(compareRuntimes).map((runtime) => {
    const major = runtime.version.split('.')[0]!;
    const deviceTypes = types.filter(
      (type) =>
        type.platform === runtime.platform &&
        (type.osVersions.includes(major) ||
          devices.some(
            (device) =>
              device.runtime.identifier === runtime.identifier &&
              device.deviceType.identifier === type.identifier,
          )),
    );
    return { runtime, deviceTypes };
  });
}

/** Every Limrun model's device type, then any other type a running device reports. */
export function listedDeviceTypes(devices: SimDevice[]): SimDeviceType[] {
  const types = knownDeviceTypes();
  for (const device of devices) {
    if (!types.some((type) => type.identifier === device.deviceType.identifier))
      types.push(device.deviceType);
  }
  return types;
}

function compareRuntimes(a: SimRuntime, b: SimRuntime): number {
  if (a.platform !== b.platform) return a.platform === 'iOS' ? -1 : 1;
  const [aMajor, aMinor] = a.version.split('.').map(Number);
  const [bMajor, bMinor] = b.version.split('.').map(Number);
  return aMajor! - bMajor! || aMinor! - bMinor!;
}

// ---------- list ----------

export type ListKind = 'devices' | 'devicetypes' | 'runtimes' | 'pairs';

export type ListArgs = {
  kind?: ListKind;
  json: boolean;
  /** A search term, or `available`, which keeps everything because every device is available. */
  search?: string;
};

/** Parses `list [-j|--json] [-v] [devices|devicetypes|runtimes|pairs] [<search term>|available]`. */
export function parseListArgs(args: string[]): ListArgs {
  const out: ListArgs = { json: false };
  const positional: string[] = [];
  for (const arg of args) {
    if (arg === '-j' || arg === '--json') out.json = true;
    else if (arg === '-v' || arg === '-e') continue;
    else if (arg.startsWith('-'))
      throw new SimctlCompatError(`Unrecognized option: ${arg}`, SIMCTL_EXIT.unsupported);
    else positional.push(arg);
  }
  if (positional[0] && ['devices', 'devicetypes', 'runtimes', 'pairs'].includes(positional[0])) {
    out.kind = positional.shift() as ListKind;
  }
  if (positional.length > 1) {
    throw new SimctlCompatError(`Unexpected argument: ${positional[1]}`, SIMCTL_EXIT.unsupported);
  }
  if (positional[0] && positional[0] !== 'available') out.search = positional[0];
  return out;
}

function matches(search: string | undefined, ...fields: string[]): boolean {
  if (!search) return true;
  const term = search.toLowerCase();
  return fields.some((field) => field.toLowerCase().includes(term));
}

/** Encodes a major version the way CoreSimulator does: major << 16 | minor << 8 | patch. */
function encodedVersion(major: string): number {
  return Number(major) * 65536;
}

function deviceTypeJson(type: SimDeviceType) {
  return {
    productFamily: type.productFamily,
    bundlePath: '',
    maxRuntimeVersion: 4294967295,
    maxRuntimeVersionString: '65535.255.255',
    identifier: type.identifier,
    minRuntimeVersionString: `${type.minMajor}.0.0`,
    minRuntimeVersion: encodedVersion(type.minMajor),
    name: type.name,
  };
}

function runtimeJson(runtime: SimRuntime, deviceTypes: SimDeviceType[]) {
  return {
    isAvailable: true,
    version: runtime.version,
    isInternal: false,
    buildversion: '',
    supportedArchitectures: ['arm64'],
    supportedDeviceTypes: deviceTypes.map((type) => ({
      bundlePath: '',
      name: type.name,
      identifier: type.identifier,
      productFamily: type.productFamily,
    })),
    identifier: runtime.identifier,
    platform: runtime.platform,
    bundlePath: '',
    runtimeRoot: '',
    name: runtime.name,
  };
}

function deviceJson(device: SimDevice) {
  return {
    // A given device the API will not show has no creation time to report.
    ...(device.state === 'Booted' && device.instance.metadata.createdAt ?
      { lastBootedAt: device.instance.metadata.createdAt }
    : {}),
    dataPath: '',
    dataPathSize: 0,
    logPath: '',
    udid: device.udid,
    isAvailable: true,
    logPathSize: 0,
    deviceTypeIdentifier: device.deviceType.identifier,
    state: device.state,
    name: device.name,
  };
}

function filteredDevices(devices: SimDevice[], search: string | undefined): SimDevice[] {
  return devices
    .filter((device) => matches(search, device.name, device.udid, device.state))
    .sort((a, b) => a.name.localeCompare(b.name) || a.udid.localeCompare(b.udid));
}

/** The JSON `simctl list --json` prints for the parsed arguments. */
export function listJson(devices: SimDevice[], args: ListArgs): Record<string, unknown> {
  const runtimes = listedRuntimes(devices);
  const out: Record<string, unknown> = {};
  if (!args.kind || args.kind === 'devicetypes') {
    out['devicetypes'] = listedDeviceTypes(devices)
      .filter((type) => matches(args.search, type.name, type.identifier))
      .map(deviceTypeJson);
  }
  if (!args.kind || args.kind === 'runtimes') {
    out['runtimes'] = runtimes
      .filter(({ runtime }) => matches(args.search, runtime.name, runtime.identifier))
      .map(({ runtime, deviceTypes }) => runtimeJson(runtime, deviceTypes));
  }
  if (!args.kind || args.kind === 'devices') {
    const byRuntime: Record<string, unknown[]> = {};
    const shown = filteredDevices(devices, args.search);
    for (const { runtime } of runtimes) {
      const inRuntime = shown.filter((device) => device.runtime.identifier === runtime.identifier);
      // A search drops the runtimes it leaves empty, as simctl does.
      if (inRuntime.length > 0 || !args.search) byRuntime[runtime.identifier] = inRuntime.map(deviceJson);
    }
    out['devices'] = byRuntime;
  }
  if (!args.kind || args.kind === 'pairs') out['pairs'] = {};
  return out;
}

/** The text `simctl list` prints for the parsed arguments. */
export function listText(devices: SimDevice[], args: ListArgs): string {
  const runtimes = listedRuntimes(devices);
  const lines: string[] = [];
  if (!args.kind || args.kind === 'devicetypes') {
    lines.push('== Device Types ==');
    for (const type of listedDeviceTypes(devices)) {
      if (matches(args.search, type.name, type.identifier)) lines.push(`${type.name} (${type.identifier})`);
    }
  }
  if (!args.kind || args.kind === 'runtimes') {
    lines.push('== Runtimes ==');
    for (const { runtime } of runtimes) {
      if (matches(args.search, runtime.name, runtime.identifier)) {
        lines.push(`${runtime.name} (${runtime.version}) - ${runtime.identifier}`);
      }
    }
  }
  if (!args.kind || args.kind === 'devices') {
    lines.push('== Devices ==');
    const shown = filteredDevices(devices, args.search);
    for (const { runtime } of runtimes) {
      const inRuntime = shown.filter((device) => device.runtime.identifier === runtime.identifier);
      if (inRuntime.length === 0 && args.search) continue;
      lines.push(`-- ${runtime.name} --`);
      for (const device of inRuntime) lines.push(`    ${device.name} (${device.udid}) (${device.state})`);
    }
  }
  if (!args.kind || args.kind === 'pairs') lines.push('== Device Pairs ==');
  return lines.join('\n') + '\n';
}

// ---------- create ----------

export type CreateArgs = {
  name: string;
  model: IosModel;
  /** The requested major version; undefined lets the server pick the model's default. */
  osVersion?: string;
};

/**
 * Parses `create <name> <device type> [<runtime>]`. The device type is an identifier, a name or a
 * Limrun model; the runtime is an identifier (`com.apple.CoreSimulator.SimRuntime.iOS-26-0`) or a
 * name (`iOS26.0`, `iOS 26.0`, `iOS 26`). Limrun picks the minor version, so only the major counts.
 */
export function parseCreateArgs(args: string[]): CreateArgs {
  const [name, typeArg, runtimeArg, extra] = args;
  if (!name || !typeArg || extra !== undefined) {
    throw new SimctlCompatError(
      'Usage: simctl create <name> <device type id> [<runtime id>]',
      SIMCTL_EXIT.unsupported,
    );
  }
  const model = modelForDeviceType(typeArg);
  if (!model) throw new SimctlCompatError(`Invalid device type: ${typeArg}`, SIMCTL_EXIT.notFound);
  if (runtimeArg === undefined) return { name, model };
  const runtime = parseRuntimeArg(runtimeArg);
  if (!runtime) throw new SimctlCompatError(`Invalid runtime: ${runtimeArg}`, SIMCTL_EXIT.notFound);
  const device = IOS_MODEL_DEVICES[model];
  if (runtime.platform !== device.platform || !device.osVersions.includes(runtime.major)) {
    throw new SimctlCompatError(
      `Incompatible device: ${device.name} does not run ${runtime.platform} ${runtime.major} on Limrun; ` +
        `it runs ${device.osVersions.map((major) => `${device.platform} ${major}`).join(', ')}`,
      SIMCTL_EXIT.notFound,
    );
  }
  return { name, model, osVersion: runtime.major };
}

/** The Limrun model for a device type identifier, a device type name or a model name. */
export function modelForDeviceType(text: string): IosModel | undefined {
  const wanted = text.toLowerCase();
  for (const [model, device] of Object.entries(IOS_MODEL_DEVICES) as [IosModel, IosModelDevice][]) {
    if (
      model === wanted ||
      device.identifier.toLowerCase() === wanted ||
      device.name.toLowerCase() === wanted
    ) {
      return model;
    }
  }
  return undefined;
}

export function parseRuntimeArg(text: string): { platform: SimPlatform; major: string } | undefined {
  const match = text
    .trim()
    .match(/^(?:com\.apple\.CoreSimulator\.SimRuntime\.)?(ios|watchos)[\s-]?(\d+)(?:[.-]\d+){0,2}$/i);
  if (!match) return undefined;
  return { platform: match[1]!.toLowerCase() === 'ios' ? 'iOS' : 'watchOS', major: match[2]! };
}
