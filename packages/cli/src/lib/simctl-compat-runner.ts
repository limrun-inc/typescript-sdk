/**
 * `lim ios simctl --compat`: a local `xcrun simctl` whose devices are the Limrun iOS instances it
 * created, as a local simctl sees only the simulators of its own machine. Device
 * management (list, create, delete, boot) goes to the Limrun API, the file and
 * screen commands to the instance's client calls, and the rest to simctl on the instance.
 */
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { NotFoundError, PermissionDeniedError, type Ios } from '@limrun/api';
import type Limrun from '@limrun/api';
import type { IosInstance } from '@limrun/api/resources/ios-instances';
import { isLoginRequiredError } from './auth';
import { iosDeviceSelection } from './ios-device-selection';
import { findByUdid, instanceUdid } from './simulator-udid';
import {
  SIMCTL_EXIT,
  SimctlCompatError,
  deviceName,
  listJson,
  listText,
  parseCreateArgs,
  parseListArgs,
  simDevice,
  unsupported,
  type DeviceDetails,
  type SimDevice,
} from './simctl-compat';
import type { LastIosInstance } from './config';

/** Subcommands that run as simctl on the instance, with the UDID replaced by `booted`. */
export const FORWARDED_SUBCOMMANDS = new Set([
  'launch',
  'terminate',
  'openurl',
  'privacy',
  'push',
  'location',
  'status_bar',
  'ui',
  'listapps',
  'appinfo',
  'getenv',
  'pbcopy',
  'pbpaste',
  'addmedia',
  'uninstall',
]);

/** States of instances that appear as devices; terminated ones are gone. */
const LISTED_STATES = 'creating,assigned,ready,unknown';
const READY_TIMEOUT_MS = 10 * 60_000;
const READY_POLL_MS = 2_000;
/** How long `list` waits for a simulator to describe itself before showing it with defaults. */
const DETAILS_TIMEOUT_MS = 15_000;
const DETAILS_CONCURRENCY = 8;

export const SIMCTL_COMPAT_USAGE = `usage: simctl [--set <path>] [--profiles <path>] <subcommand> ...

Devices are the Limrun iOS instances this simctl created, labeled simctl-owner=<owner>,
and those LIM_SIMCTL_DEVICES_FILE gives. LIM_SIMCTL_OWNER names the owner; it defaults to
an ID made once for this machine.

Subcommands:
\tlist          List devices, device types, runtimes, or device pairs.
\tcreate        Create a new device (a Limrun iOS instance).
\tdelete        Delete specified devices, unavailable devices, or all devices.
\tboot          Wait until a device is ready.
\tshutdown      Accepted for compatibility; instances keep running until deleted.
\tbootstatus    Wait until a device is ready.
\tinstall       Install an app on a device.
\tio            Take a screenshot (io <device> screenshot <file>).
\tkeychain      Trust a root certificate (keychain <device> add-root-cert <file>).
\t${[...FORWARDED_SUBCOMMANDS].join(', ')}
\t              Run on the device as with simctl.
`;

export type SimctlCompatIO = {
  stdout: (chunk: string | Buffer) => void;
  stderr: (chunk: string | Buffer) => void;
  readStdin: () => Promise<Buffer>;
};

export type ConnectedIosClient = { client: Ios.InstanceClient; disconnect: () => void };

export type SimctlCompatDeps = {
  connect: (target: LastIosInstance) => Promise<ConnectedIosClient>;
  /** The value of the owner label on the devices this simctl creates and sees. */
  owner: () => string;
  /** What each device's simulator reported, by instance ID; a cache that may lose entries. */
  loadDetails: () => Record<string, DeviceDetails>;
  writeDetails: (id: string, details: DeviceDetails) => void;
  removeDetails: (id: string) => void;
  /** Remembers a created instance as the workspace's last iOS instance. */
  registerCreated: (instance: IosInstance) => void;
  /** Drops local state of a deleted instance: its daemon session and last-instance records. */
  forgetDeleted: (instanceId: string) => void;
  /** Instances given with their credentials, which are devices as if this machine created them. */
  givenDevices: () => GivenDevice[];
  /** Whether a given instance's own endpoint still answers its token; false once it has ended. */
  givenAlive: (device: GivenDevice) => Promise<boolean>;
  sleep: (ms: number) => Promise<void>;
};

/** An instance handed to simctl with its credentials, such as the simulator an Xcode sandbox is attached to. */
export type GivenDevice = { id: string; apiUrl: string; token: string; name?: string };

/**
 * Names a JSON file of devices given to simctl, `{"devices": [{"id", "apiUrl", "token", "name"}]}`.
 * They are devices as if this machine created them, and simctl drives them with their own token
 * even where the API key or workload token cannot read them.
 */
export const GIVEN_DEVICES_FILE_ENV = 'LIM_SIMCTL_DEVICES_FILE';

/** Reads the devices the file in LIM_SIMCTL_DEVICES_FILE gives; none without one. */
export function loadGivenDevices(file = process.env[GIVEN_DEVICES_FILE_ENV]): GivenDevice[] {
  if (!file) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    // A missing file gives no devices: whoever wrote it has nothing to give right now.
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw new SimctlCompatError(
      `Unable to read ${GIVEN_DEVICES_FILE_ENV} (${file}): ${
        err instanceof Error ? err.message : String(err)
      }`,
      SIMCTL_EXIT.failure,
    );
  }
  const devices = (parsed as { devices?: unknown })?.devices;
  if (!Array.isArray(devices)) return [];
  return devices.filter(
    (device): device is GivenDevice =>
      typeof device?.id === 'string' &&
      device.id.startsWith('ios_') &&
      typeof device.apiUrl === 'string' &&
      typeof device.token === 'string',
  );
}

/**
 * The label marking the instances a simctl created. Its value names the simctl, so each sees only
 * its own devices: list, delete all and every device argument never reach the rest of the account.
 */
export const OWNER_LABEL = 'simctl-owner';

/** Names the owner, as an Xcode sandbox does with its instance ID; else the machine's own ID. */
export const OWNER_ENV = 'LIM_SIMCTL_OWNER';

const LIM_DIR = path.join(os.homedir(), '.lim');

/** The owner from LIM_SIMCTL_OWNER, or an ID made once for this machine. */
export function simctlOwner(dir = LIM_DIR): string {
  const named = process.env[OWNER_ENV]?.trim();
  if (named) return named;
  const file = path.join(dir, 'simctl-owner');
  try {
    const existing = fs.readFileSync(file, 'utf8').trim();
    if (existing) return existing;
  } catch {
    // Made below on first use.
  }
  const id = `machine-${crypto.randomBytes(12).toString('hex')}`;
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  try {
    // Exclusive, so two first commands at once agree on one ID.
    fs.writeFileSync(file, id, { flag: 'wx', mode: 0o600 });
    return id;
  } catch {
    return fs.readFileSync(file, 'utf8').trim();
  }
}

/** One file per device, so simctl commands running at once never write over each other. */
const DETAILS_DIR = path.join(LIM_DIR, 'simctl-device-details');

export function loadDeviceDetails(dir = DETAILS_DIR): Record<string, DeviceDetails> {
  const details: Record<string, DeviceDetails> = {};
  let names: string[];
  try {
    names = fs.readdirSync(dir);
  } catch {
    return details;
  }
  for (const name of names) {
    if (!name.endsWith('.json')) continue;
    try {
      const parsed = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')) as unknown;
      if (parsed && typeof parsed === 'object')
        details[name.slice(0, -'.json'.length)] = parsed as DeviceDetails;
    } catch {
      // A file another simctl is replacing reads again on the next command.
    }
  }
  return details;
}

export function writeDeviceDetails(id: string, details: DeviceDetails, dir = DETAILS_DIR): void {
  const file = path.join(dir, `${id}.json`);
  try {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const temporary = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(temporary, JSON.stringify(details), { mode: 0o600 });
    fs.renameSync(temporary, file);
  } catch {
    // A cache that cannot be written only costs a reconnect on the next list.
  }
}

export function removeDeviceDetails(id: string, dir = DETAILS_DIR): void {
  fs.rmSync(path.join(dir, `${id}.json`), { force: true });
}

function withTimeout<T>(promise: Promise<T>, ms: number, onLate: (value: T) => void): Promise<T | undefined> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      settled = true;
      resolve(undefined);
    }, ms);
    promise.then(
      (value) => {
        if (settled) onLate(value);
        else {
          settled = true;
          clearTimeout(timer);
          resolve(value);
        }
      },
      (err) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(err);
        }
      },
    );
  });
}

async function mapLimit<T>(items: T[], limit: number, fn: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) await fn(items[next++]!);
    }),
  );
}

/** A given device's instance, with its credentials and, without a display name, its given name. */
function withGivenCredentials(instance: IosInstance, device: GivenDevice): IosInstance {
  return {
    ...instance,
    metadata: { ...instance.metadata, displayName: instance.metadata.displayName || device.name },
    status: { ...instance.status, apiUrl: device.apiUrl, token: device.token },
  };
}

/** A given device the API will not show: running, as whoever gave it says. */
function givenInstance(device: GivenDevice): IosInstance {
  return {
    metadata: {
      id: device.id,
      createdAt: '',
      organizationId: '',
      ...(device.name ? { displayName: device.name } : {}),
    },
    spec: {} as IosInstance['spec'],
    status: { state: 'ready', apiUrl: device.apiUrl, token: device.token },
  } as IosInstance;
}

/** simctl boot options that may take their value as the next argument. */
const BOOT_VALUE_OPTIONS = new Set(['--arch', '--disabled-jobs', '--enabled-jobs']);

/**
 * The first argument that is not an option or an option's value: where simctl subcommands take
 * the device.
 */
export function deviceArgIndex(args: string[], valueOptions: ReadonlySet<string> = new Set()): number {
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;
    if (!arg.startsWith('-')) return i;
    if (valueOptions.has(arg)) i++;
  }
  return -1;
}

/** A DER certificate as PEM; PEM text is returned as is. */
export function certificatePem(data: Buffer): string {
  const text = data.toString('utf8');
  if (text.includes('-----BEGIN CERTIFICATE-----')) return text;
  const base64 = data
    .toString('base64')
    .match(/.{1,64}/g)!
    .join('\n');
  return `-----BEGIN CERTIFICATE-----\n${base64}\n-----END CERTIFICATE-----\n`;
}

/** Waits for a simctl execution to exit while streaming its output; resolves to the exit code. */
export function streamSimctl(execution: Ios.SimctlExecution, io: SimctlCompatIO): Promise<number> {
  execution.on('stdout', (chunk: Buffer) => io.stdout(chunk));
  execution.on('stderr', (chunk: Buffer) => io.stderr(chunk));
  return new Promise<number>((resolve, reject) => {
    execution.once('exit', (code: number) => resolve(code));
    execution.once('error', reject);
  });
}

export class SimctlCompat {
  private instanceList?: IosInstance[];
  private given = new Map<string, GivenDevice>();
  private cachedDetails: Record<string, DeviceDetails> = {};

  constructor(
    private readonly lim: Limrun,
    private readonly io: SimctlCompatIO,
    private readonly deps: SimctlCompatDeps,
  ) {}

  /**
   * Runs one simctl command line and returns its exit status. simctl failures are written to
   * standard error; any other error is thrown.
   */
  async run(args: string[]): Promise<number> {
    try {
      return await this.dispatch(args);
    } catch (err) {
      if (!(err instanceof SimctlCompatError)) throw err;
      this.io.stderr(`${err.message}\n`);
      return err.exitCode;
    }
  }

  private async dispatch(args: string[]): Promise<number> {
    // simctl's global options name a device set; Limrun has one, the caller's instances.
    while (args[0] === '--set' || args[0] === '--profiles') args = args.slice(2);
    const [subcommand, ...rest] = args;
    switch (subcommand) {
      case undefined:
      case 'help':
      case '--help':
      case '-h':
        this.io.stdout(SIMCTL_COMPAT_USAGE);
        return 0;
      case 'list':
        return this.list(rest);
      case 'create':
        return this.create(rest);
      case 'delete':
        return this.delete(rest);
      case 'boot':
        return this.boot(rest);
      case 'shutdown':
        return this.shutdown(rest);
      case 'bootstatus':
        return this.bootstatus(rest);
      case 'install':
        return this.install(rest);
      case 'io':
        return this.ioCommand(rest);
      case 'keychain':
        return this.keychain(rest);
      default:
        if (FORWARDED_SUBCOMMANDS.has(subcommand)) return this.forward(subcommand, rest);
        throw unsupported(subcommand);
    }
  }

  // ---------- devices ----------

  /**
   * The live instances this simctl created, found by their owner label, and those it was given;
   * other instances of the account are never devices. A given instance the API will not show is
   * taken as ready, with its own credentials, while its own endpoint answers. One that cannot be
   * looked up now is left out of this command.
   */
  private async instances(): Promise<IosInstance[]> {
    if (!this.instanceList) {
      this.given = new Map(this.deps.givenDevices().map((device) => [device.id, device]));
      const items: IosInstance[] = [];
      const unreachable: string[] = [];
      try {
        for await (const instance of this.lim.iosInstances.list({
          labelSelector: `${OWNER_LABEL}=${this.deps.owner()}`,
          state: LISTED_STATES,
        })) {
          const device = this.given.get(instance.metadata.id);
          items.push(device ? withGivenCredentials(instance, device) : instance);
        }
      } catch (err) {
        if (isLoginRequiredError(err)) throw err;
        // A credential that may not list instances has created none; given devices still work.
        if (!(err instanceof PermissionDeniedError)) throw err;
      }
      const listed = new Set(items.map((instance) => instance.metadata.id));
      await mapLimit(
        [...this.given.values()].filter((device) => !listed.has(device.id)),
        DETAILS_CONCURRENCY,
        async (device) => {
          try {
            items.push(withGivenCredentials(await this.lim.iosInstances.get(device.id), device));
          } catch (err) {
            // A missing or expired login is the CLI's to handle, never a device that is gone.
            if (isLoginRequiredError(err)) throw err;
            // Director answers 404 for an instance outside the credential's folders, and 403 to a
            // credential that may see none; either way the device's own token still reaches it.
            // Director also answers 404 once the instance has ended, which its own endpoint tells.
            if (err instanceof PermissionDeniedError || err instanceof NotFoundError) {
              if (await this.deps.givenAlive(device)) items.push(givenInstance(device));
            } else {
              unreachable.push(
                `${instanceUdid(device.id)} (${err instanceof Error ? err.message : String(err)})`,
              );
            }
          }
        },
      );
      if (unreachable.length > 0) {
        this.io.stderr(
          `simctl: leaving out devices that cannot be looked up now: ${unreachable.join(', ')}\n`,
        );
      }
      // Oldest first, as simctl lists devices in a stable order.
      this.instanceList = items
        .filter(
          (instance) => instance.status.state !== 'terminated' && instance.status.state !== 'terminating',
        )
        .sort((a, b) => a.metadata.createdAt.localeCompare(b.metadata.createdAt));
    }
    return this.instanceList;
  }

  /**
   * Every instance as a device, with what its simulator reports about itself. Simulators not seen
   * before are asked until they report both model and OS version, which never change for an
   * instance. A device's entry leaves the cache when this simctl deletes it; the directory is
   * shared by every owner, so a device missing from this list is no reason to drop one.
   */
  private async devices(): Promise<SimDevice[]> {
    const instances = await this.instances();
    this.cachedDetails = this.deps.loadDetails();
    const unknown = instances.filter((instance) => {
      const details = this.cachedDetails[instance.metadata.id];
      return instance.status.state === 'ready' && !(details?.model && details?.osVersion);
    });
    await mapLimit(unknown, DETAILS_CONCURRENCY, async (instance) => {
      const id = instance.metadata.id;
      const reported = await this.simulatorDetails(instance);
      if (!reported) return;
      this.cachedDetails[id] = { ...this.cachedDetails[id], ...reported };
      this.deps.writeDetails(id, this.cachedDetails[id]!);
    });
    return instances.map((instance) => simDevice(instance, this.cachedDetails[instance.metadata.id]));
  }

  /** The model and OS version the instance's simulator reports, or undefined if it cannot say. */
  private async simulatorDetails(instance: IosInstance): Promise<DeviceDetails | undefined> {
    try {
      const connected = await withTimeout(this.connect(instance), DETAILS_TIMEOUT_MS, (late) =>
        late.disconnect(),
      );
      if (!connected) return undefined;
      try {
        const info = connected.client.deviceInfo;
        return info?.model ?
            { model: info.model, ...(info.osVersion ? { osVersion: info.osVersion } : {}) }
          : undefined;
      } finally {
        connected.disconnect();
      }
    } catch {
      // An instance this credential can read but not control, or one going away, shows defaults.
      return undefined;
    }
  }

  private connect(instance: IosInstance): Promise<ConnectedIosClient> {
    return this.deps.connect({
      id: instance.metadata.id,
      type: 'ios',
      ...(instance.status.apiUrl ? { apiUrl: instance.status.apiUrl } : {}),
      ...(instance.status.token ? { token: instance.status.token } : {}),
    });
  }

  /** The instance a device argument names: a UDID, an instance ID, or `booted`. */
  private async resolve(arg: string | undefined): Promise<IosInstance> {
    if (!arg) throw new SimctlCompatError('Missing device argument.', SIMCTL_EXIT.unsupported);
    const instances = await this.instances();
    if (arg.toLowerCase() === 'booted') {
      const booted = instances.filter((instance) => instance.status.state === 'ready');
      if (booted.length === 0)
        throw new SimctlCompatError('No devices are booted.', SIMCTL_EXIT.invalidState);
      if (booted.length > 1) {
        throw new SimctlCompatError(
          `${booted.length} devices are booted; pass the UDID of one instead of "booted". See simctl list devices booted.`,
          SIMCTL_EXIT.invalidState,
        );
      }
      return booted[0]!;
    }
    const instance = findByUdid(instances, arg);
    if (!instance) throw new SimctlCompatError(`Invalid device: ${arg}`, SIMCTL_EXIT.notFound);
    return instance;
  }

  /** Waits until the instance is ready; it is ready once its simulator has booted. */
  private async waitForReady(instance: IosInstance): Promise<IosInstance> {
    const deadline = Date.now() + READY_TIMEOUT_MS;
    let current = instance;
    while (current.status.state !== 'ready') {
      if (current.status.state === 'terminating' || current.status.state === 'terminated') {
        throw new SimctlCompatError(
          `Unable to boot device ${instanceUdid(current.metadata.id)}: the instance has ended` +
            (current.status.errorMessage ? ` (${current.status.errorMessage})` : ''),
          SIMCTL_EXIT.invalidState,
        );
      }
      if (Date.now() > deadline) {
        throw new SimctlCompatError(
          `Timed out waiting for device ${instanceUdid(current.metadata.id)} to boot.`,
          SIMCTL_EXIT.failure,
        );
      }
      await this.deps.sleep(READY_POLL_MS);
      current = await this.lim.iosInstances.get(current.metadata.id);
      const device = this.given.get(current.metadata.id);
      if (device) current = withGivenCredentials(current, device);
    }
    return current;
  }

  private async withClient<T>(
    arg: string | undefined,
    fn: (client: Ios.InstanceClient, instance: IosInstance) => Promise<T>,
  ): Promise<T> {
    const instance = await this.waitForReady(await this.resolve(arg));
    const { client, disconnect } = await this.connect(instance);
    try {
      return await fn(client, instance);
    } finally {
      disconnect();
    }
  }

  // ---------- subcommands ----------

  private async list(args: string[]): Promise<number> {
    const parsed = parseListArgs(args);
    // Device types and runtimes come from the model table alone; only devices need the API.
    const devices = parsed.kind === 'devicetypes' || parsed.kind === 'pairs' ? [] : await this.devices();
    this.io.stdout(
      parsed.json ? `${JSON.stringify(listJson(devices, parsed), null, 2)}\n` : listText(devices, parsed),
    );
    return 0;
  }

  private async create(args: string[]): Promise<number> {
    const parsed = parseCreateArgs(args);
    let instance: IosInstance;
    try {
      instance = await this.lim.iosInstances.create({
        wait: true,
        // The instance name stays unset, so the API files it in the caller's default folder. The
        // owner label is how this simctl finds it again.
        metadata: { displayName: parsed.name, labels: { [OWNER_LABEL]: this.deps.owner() } },
        spec: iosDeviceSelection(parsed.osVersion, parsed.model),
      });
    } catch (err) {
      if (!(err instanceof PermissionDeniedError) || isLoginRequiredError(err)) throw err;
      throw new SimctlCompatError(
        `Unable to create device: this machine may not create simulators (${err.message}).`,
        SIMCTL_EXIT.failure,
      );
    }
    this.deps.registerCreated(instance);
    const details: DeviceDetails = {
      requestedModel: parsed.model,
      ...(parsed.osVersion ? { requestedMajor: parsed.osVersion } : {}),
    };
    if (instance.status.state === 'ready') Object.assign(details, await this.simulatorDetails(instance));
    this.deps.writeDetails(instance.metadata.id, details);
    this.io.stdout(`${instanceUdid(instance.metadata.id)}\n`);
    return 0;
  }

  private async delete(args: string[]): Promise<number> {
    if (args.length === 0) {
      throw new SimctlCompatError(
        'Usage: simctl delete <device> [... <device>] | unavailable | all',
        SIMCTL_EXIT.unsupported,
      );
    }
    let targets: IosInstance[];
    if (args.length === 1 && args[0] === 'unavailable') {
      // Every listed device is available.
      targets = [];
    } else if (args.length === 1 && args[0] === 'all') {
      targets = await this.instances();
    } else {
      targets = [];
      for (const arg of args) targets.push(await this.resolve(arg));
    }
    // Like simctl, a device that cannot be deleted does not stop the others.
    let status = 0;
    for (const instance of targets) {
      const id = instance.metadata.id;
      try {
        await this.lim.iosInstances.delete(id);
      } catch (err) {
        if (isLoginRequiredError(err)) throw err;
        // A given device outside the credential's folders answers 404, not 403.
        if (err instanceof PermissionDeniedError || (err instanceof NotFoundError && this.given.has(id))) {
          this.io.stderr(
            `Unable to delete device ${instanceUdid(id)}: this machine may use it but not delete it.\n`,
          );
          status = SIMCTL_EXIT.failure;
          continue;
        }
        if (!(err instanceof NotFoundError)) throw err;
      }
      this.deps.removeDetails(id);
      this.deps.forgetDeleted(id);
    }
    return status;
  }

  private async boot(args: string[]): Promise<number> {
    await this.waitForReady(await this.resolve(args[deviceArgIndex(args, BOOT_VALUE_OPTIONS)]));
    return 0;
  }

  private async shutdown(args: string[]): Promise<number> {
    const arg = args[deviceArgIndex(args)];
    // Instances run until they are deleted or time out, so there is nothing to shut down.
    if (arg !== 'all') await this.resolve(arg);
    return 0;
  }

  private async bootstatus(args: string[]): Promise<number> {
    const instance = await this.resolve(args[deviceArgIndex(args)]);
    this.io.stdout(
      `Monitoring boot status for ${deviceName(instance)} (${instanceUdid(instance.metadata.id)}).\n`,
    );
    const wasReady = instance.status.state === 'ready';
    await this.waitForReady(instance);
    this.io.stdout(wasReady ? 'Device already booted, nothing to do.\n' : 'Device booted.\n');
    return 0;
  }

  private async install(args: string[]): Promise<number> {
    const [device, appPath, extra] = args;
    if (!device || !appPath || extra !== undefined) {
      throw new SimctlCompatError('Usage: simctl install <device> <path>', SIMCTL_EXIT.unsupported);
    }
    if (!fs.existsSync(appPath)) {
      throw new SimctlCompatError(`Failed to install the app: no such file ${appPath}`, SIMCTL_EXIT.failure);
    }
    // The bundle goes straight to the simulator, the way `lim ios sync` sends it, without asset storage.
    await this.withClient(device, (client) =>
      client.syncApp(appPath, { install: true, launchMode: 'None', watch: false }),
    );
    return 0;
  }

  private async ioCommand(args: string[]): Promise<number> {
    const [device, operation, ...rest] = args;
    if (operation !== 'screenshot') throw unsupported(`io ${operation ?? ''}`.trim());
    let type: string | undefined;
    const positional: string[] = [];
    for (let i = 0; i < rest.length; i++) {
      const arg = rest[i]!;
      const [option, inline] = arg.split(/=(.*)/s, 2);
      if (option === '--type' || option === '-t') {
        type = inline ?? rest[++i];
      } else if (option === '--display' || option === '--mask') {
        // The display and mask are the simulator's own; there is nothing to choose.
        if (inline === undefined) i++;
      } else if (arg.startsWith('-') && arg !== '-') {
        throw new SimctlCompatError(`Unrecognized option: ${arg}`, SIMCTL_EXIT.unsupported);
      } else {
        positional.push(arg);
      }
    }
    const file = positional[0];
    if (!file || positional.length > 1) {
      throw new SimctlCompatError(
        'Usage: simctl io <device> screenshot [--type=png|jpeg] <file>',
        SIMCTL_EXIT.unsupported,
      );
    }
    type = (type ?? (/\.jpe?g$/i.test(file) ? 'jpeg' : 'png')).toLowerCase();
    if (type === 'jpg') type = 'jpeg';
    if (type !== 'png' && type !== 'jpeg') throw unsupported(`screenshot type ${type}`);
    const screenshot = await this.withClient(device, (client) =>
      client.screenshot({ format: type as 'png' | 'jpeg', size: 'full' }),
    );
    const data = Buffer.from(screenshot.base64, 'base64');
    if (file === '-') {
      this.io.stdout(data);
    } else {
      fs.writeFileSync(file, data);
      this.io.stderr(`Wrote screenshot to: ${file}\n`);
    }
    return 0;
  }

  private async keychain(args: string[]): Promise<number> {
    const [device, operation, file, extra] = args;
    if (operation !== 'add-root-cert') throw unsupported(`keychain ${operation ?? ''}`.trim());
    if (!file || extra !== undefined) {
      throw new SimctlCompatError(
        'Usage: simctl keychain <device> add-root-cert <path>',
        SIMCTL_EXIT.unsupported,
      );
    }
    if (!fs.existsSync(file)) {
      throw new SimctlCompatError(`Failed to read certificate: no such file ${file}`, SIMCTL_EXIT.failure);
    }
    const pem = certificatePem(fs.readFileSync(file));
    await this.withClient(device, (client) => client.addCaCertificate(pem));
    return 0;
  }

  private async forward(subcommand: string, args: string[]): Promise<number> {
    const index = deviceArgIndex(args);
    if (index < 0)
      throw new SimctlCompatError(`Missing device argument for ${subcommand}.`, SIMCTL_EXIT.unsupported);
    // pbcopy reads standard input; read it before connecting, as simctl would.
    const stdin = subcommand === 'pbcopy' ? await this.io.readStdin() : undefined;
    const remoteArgs = [subcommand, ...args.slice(0, index), 'booted', ...args.slice(index + 1)];
    return this.withClient(args[index], async (client) => {
      const uploaded: string[] = [];
      try {
        await this.uploadLocalFiles(client, subcommand, remoteArgs, index + 2, uploaded);
        const execution = client.simctl(remoteArgs, stdin === undefined ? {} : { stdin });
        return await streamSimctl(execution, this.io);
      } finally {
        for (const name of uploaded) await client.deleteFile(name).catch(() => {});
      }
    });
  }

  /**
   * push and addmedia read files, which simctl on the instance cannot see. Uploads them to the
   * instance and points the arguments at the copies, which `uploaded` collects for cleanup.
   */
  private async uploadLocalFiles(
    client: Ios.InstanceClient,
    subcommand: string,
    remoteArgs: string[],
    firstAfterDevice: number,
    uploaded: string[],
  ): Promise<void> {
    const upload = async (localPath: string, label: string): Promise<string> => {
      const name = `limrun-simctl-${label}-${process.pid}-${uploaded.length}-${path.basename(localPath)}`;
      const remotePath = await client.pushFile(localPath, name);
      uploaded.push(name);
      return remotePath;
    };
    if (subcommand === 'push') {
      const last = remoteArgs.length - 1;
      if (last < firstAfterDevice) return;
      const payload = remoteArgs[last]!;
      if (payload === '-') {
        // The instance's simctl takes standard input only for pbcopy, so the payload goes as a file.
        const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'lim-simctl-push-'));
        try {
          const file = path.join(directory, 'payload.json');
          fs.writeFileSync(file, await this.io.readStdin());
          remoteArgs[last] = await upload(file, 'push');
        } finally {
          fs.rmSync(directory, { recursive: true, force: true });
        }
      } else if (fs.existsSync(payload)) {
        remoteArgs[last] = await upload(payload, 'push');
      } else {
        throw new SimctlCompatError(`Unable to read payload file: ${payload}`, SIMCTL_EXIT.failure);
      }
    } else if (subcommand === 'addmedia') {
      for (let i = firstAfterDevice; i < remoteArgs.length; i++) {
        const media = remoteArgs[i]!;
        if (!fs.existsSync(media)) {
          throw new SimctlCompatError(`Unable to add media: no such file ${media}`, SIMCTL_EXIT.failure);
        }
        if (fs.statSync(media).isDirectory()) {
          throw new SimctlCompatError(`Unable to add media: ${media} is a folder`, SIMCTL_EXIT.failure);
        }
        remoteArgs[i] = await upload(media, 'media');
      }
    }
  }
}
