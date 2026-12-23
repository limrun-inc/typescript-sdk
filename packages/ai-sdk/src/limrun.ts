import Limrun, { createInstanceClient, Ios, NotFoundError, PermissionDeniedError } from '@limrun/api';
import { tool, type Tool } from 'ai';
import { z } from 'zod';
import { androidToolDefinitions, createAndroidTools, type AndroidTools } from './android.js';
import { createIosTools, iosToolDefinitions, type IosTools } from './ios.js';
import { createMacosTools, macosToolDefinitions, type MacosTools } from './macos.js';
import { instanceToken } from '@limrun/api/instance-token';
import { parseApp, sleep, type NoInput, type ResolveApp, type ToolDefinition } from './shared.js';

const PLATFORMS = ['ios', 'android', 'macos'] as const;
/** A kind of device: iOS simulator, Android emulator or macOS virtual machine. */
export type Platform = (typeof PLATFORMS)[number];

type WithInstanceId<T, Prefix extends string> = {
  [K in keyof T as `${Prefix}${Capitalize<K & string>}`]: T[K] extends Tool<infer I, infer O> ?
    Tool<I & { instanceId: string }, O>
  : never;
};

type InstanceSummary = {
  instanceId: string;
  platform: Platform;
  state: string;
  region: string;
  terminationReason?: string;
  errorMessage?: string;
};
type CreateInput = { apps?: string[]; inactivityTimeout?: string; tunnel?: string };
type UploadedApp = { name: string; platform?: string };

type IosToolSet = WithInstanceId<IosTools, 'ios'> & {
  createIosSimulator: Tool<CreateInput, InstanceSummary>;
};
type AndroidToolSet = WithInstanceId<AndroidTools, 'android'> & {
  createAndroidEmulator: Tool<CreateInput, InstanceSummary>;
};
type MacosToolSet = WithInstanceId<MacosTools, 'macos'> & {
  createMacosInstance: Tool<Omit<CreateInput, 'apps'>, InstanceSummary>;
};

/**
 * Tools in {@link LimrunTools.tools}: the management tools, and the create and device
 * tools of each platform in `P`.
 */
export type LimrunToolSet<P extends Platform = Platform> = {
  getInstance: Tool<{ instanceId: string }, InstanceSummary>;
  listInstances: Tool<NoInput, { instances: InstanceSummary[]; truncated: boolean }>;
  deleteInstance: Tool<{ instanceId: string }, { deleted: string }>;
  listUploadedApps: Tool<{ namePrefix?: string }, { apps: UploadedApp[]; truncated: boolean }>;
} & ('ios' extends P ? IosToolSet : unknown) &
  ('android' extends P ? AndroidToolSet : unknown) &
  ('macos' extends P ? MacosToolSet : unknown);

/** Options for {@link limrunTools}. */
export type LimrunToolsOptions<P extends Platform = Platform> = {
  /**
   * The platforms the model gets tools for. Defaults to all three. Every tool's schema goes
   * to the model on each step, so leaving out platforms the agent does not use saves tokens.
   */
  platforms?: readonly P[];
};

/** Returned by {@link limrunTools}. */
export type LimrunTools<P extends Platform = Platform> = {
  tools: LimrunToolSet<P>;
  /**
   * Disconnects from every device the tools connected to, and deletes the devices the model
   * created and did not delete. Throws an AggregateError naming each device it could not delete.
   */
  close(): Promise<void>;
};

type Instance = Limrun.IosInstance | Limrun.AndroidInstance | Limrun.MacosInstance;

// A client stops reconnecting after a few failed attempts, so a dead one is replaced.
type Device = { tools: Record<string, Tool>; alive(): boolean; disconnect(): void };

function toDevice<C extends { getConnectionState(): string; disconnect(): void }>(
  client: C,
  tools: object,
): Device {
  return {
    tools: tools as Record<string, Tool>,
    alive: () => client.getConnectionState() !== 'disconnected',
    disconnect: () => client.disconnect(),
  };
}

const deviceKind = {
  ios: { one: 'an iOS simulator', many: 'iOS simulators' },
  android: { one: 'an Android emulator', many: 'Android emulators' },
  macos: { one: 'a macOS virtual machine', many: 'macOS virtual machines' },
} satisfies Record<Platform, { one: string; many: string }>;

function parsePlatform(instanceId: string): Platform {
  const platform = PLATFORMS.find((p) => instanceId.startsWith(`${p}_`));
  if (!platform) {
    throw new Error(`${instanceId} is not an instance ID. IDs start with ios_, android_, or macos_.`);
  }
  return platform;
}

const andList = new Intl.ListFormat('en', { type: 'conjunction' });
const orList = new Intl.ListFormat('en', { type: 'disjunction' });

function summarize(platform: Platform, instance: Instance): InstanceSummary {
  const { state, terminationReason, errorMessage } = instance.status;
  return {
    instanceId: instance.metadata.id,
    platform,
    state,
    region: instance.spec.region,
    ...(terminationReason && { terminationReason }),
    ...(errorMessage && { errorMessage }),
  };
}

const appsInput = z
  .array(z.string())
  .optional()
  .describe(
    'Apps to install before the device is ready: https URLs of app archives, or names of apps uploaded to Limrun from listUploadedApps. An iOS app is a zip or tar.gz of a simulator .app folder; an Android app is an APK.',
  );

const inactivityTimeoutInput = z
  .string()
  .optional()
  .describe(
    'How long the device may go unused before it stops, such as "10m" or "1h". Defaults to the organization setting.',
  );

const tunnelInput = z
  .string()
  .min(1)
  .optional()
  .describe(
    "Name of a private tunnel the organization runs, so the device reaches services in the organization's private network. The device is ready only once the tunnel attaches.",
  );

const createInput = z.object({
  apps: appsInput,
  inactivityTimeout: inactivityTimeoutInput,
  tunnel: tunnelInput,
});

const instanceIdInput = z.string().describe('The instance to act on, from a create tool or listInstances.');

function createBody({ apps, inactivityTimeout, tunnel }: CreateInput) {
  return {
    wait: true as const,
    spec: {
      ...(apps?.length && {
        initialAssets: apps.map((app) => {
          const source = parseApp(app);
          return typeof source === 'string' ?
              { kind: 'App' as const, source: 'URL' as const, url: source }
            : { kind: 'App' as const, source: 'AssetName' as const, assetName: source.assetName };
        }),
      }),
      ...(inactivityTimeout && { inactivityTimeout }),
      ...(tunnel && { tunnel }),
    },
  };
}

/** Turns each per-device tool definition into one that takes an instanceId and runs on that device. */
function withInstanceId(
  prefix: Platform,
  definitions: Record<string, ToolDefinition>,
  device: (instanceId: string, abortSignal: AbortSignal | undefined) => Promise<Device>,
): Record<string, Tool> {
  return Object.fromEntries(
    Object.entries(definitions).map(([name, { description, inputSchema, toModelOutput }]) => [
      prefix + name.charAt(0).toUpperCase() + name.slice(1),
      tool({
        description,
        inputSchema: inputSchema.extend({ instanceId: instanceIdInput }),
        execute: async ({ instanceId, ...input }: { instanceId: string }, options) => {
          const platform = parsePlatform(instanceId);
          if (platform !== prefix) {
            throw new Error(`${instanceId} is ${deviceKind[platform].one}, not ${deviceKind[prefix].one}.`);
          }
          const { execute } = (await device(instanceId, options.abortSignal)).tools[name]!;
          return execute!(input, options);
        },
        ...(toModelOutput && { toModelOutput }),
      } as Tool),
    ]),
  );
}

// A device another caller just created can still be starting; it usually turns ready within a minute.
const READY_TIMEOUT_MS = 60_000;
const READY_POLL_MS = 2_000;
const LIST_LIMIT = 50;

/**
 * Returns Vercel AI SDK tools that let the model create, list, drive and delete iOS
 * simulators, Android emulators and macOS virtual machines in your organization.
 *
 * The model acts with the API key of `lim` on every instance the key can reach.
 * With `options.platforms`, it gets tools only for those platforms: `listInstances` lists
 * only their devices, and the tools refuse an instance ID of any other platform.
 *
 * @param lim A Limrun client. Defaults to one that reads `LIM_API_KEY`.
 */
export function limrunTools<P extends Platform = Platform>(
  lim: Limrun = new Limrun(),
  options: LimrunToolsOptions<P> = {},
): LimrunTools<P> {
  const enabled = [...new Set<Platform>(options.platforms ?? PLATFORMS)];
  if (!enabled.length || enabled.some((p) => !PLATFORMS.includes(p))) {
    throw new Error(
      `platforms must name at least one of ${PLATFORMS.join(', ')}; got ${JSON.stringify(
        options.platforms,
      )}.`,
    );
  }
  // Such as "iOS simulators and Android emulators".
  const enabledKinds = andList.format(enabled.map((p) => deviceKind[p].many));

  function enabledPlatformOf(instanceId: string): Platform {
    const platform = parsePlatform(instanceId);
    if (!enabled.includes(platform)) {
      throw new Error(
        `${instanceId} is ${deviceKind[platform].one}, and these tools drive only ${enabledKinds}.`,
      );
    }
    return platform;
  }

  // Signs an uploaded app's name with the API key, since a device's own token may not
  // be allowed to read the organization's uploads.
  const resolveApp =
    (platform: Platform): ResolveApp =>
    async (app) => {
      const source = parseApp(app);
      if (typeof source === 'string') return { source };
      const assets = await lim.assets.list({
        nameFilter: source.assetName,
        includeAppStore: true,
        includeDownloadUrl: true,
      });
      // The filter also returns App Store apps whose name lacks the appstore/ prefix, so names are compared here.
      const named = assets.filter((a) => a.name === source.assetName && a.signedDownloadUrl);
      const asset = named.find((a) => a.platform === platform) ?? named.find((a) => !a.platform);
      if (!asset?.signedDownloadUrl) {
        const other = named[0]?.platform;
        throw new Error(
          other ?
            `${app} is built for ${other}, not ${platform}.`
          : `No uploaded app is named ${app}. listUploadedApps shows the names.`,
        );
      }
      return { source: asset.signedDownloadUrl, ...(asset.md5 && { md5: asset.md5 }) };
    };

  function connection(instance: Instance) {
    const { apiUrl } = instance.status;
    if (!apiUrl) throw new Error(`${instance.metadata.id} has no device address yet.`);
    return { apiUrl, token: instanceToken(instance) };
  }

  // Each platform's tools are built only when the platform is chosen.
  const platforms = {
    ios: {
      instances: lim.iosInstances,
      open: async (instance: Instance) => {
        const client = await Ios.createInstanceClient(connection(instance));
        return toDevice(client, createIosTools(client, resolveApp('ios')));
      },
      tools: (): Record<string, Tool> => ({
        createIosSimulator: tool({
          description:
            'Create an iOS simulator, install any apps given, and wait until it is ready. Returns its instanceId.',
          inputSchema: createInput,
          execute: async (input) => adopt('ios', await lim.iosInstances.create(createBody(input))),
        }),
        ...withInstanceId('ios', iosToolDefinitions, connect),
      }),
    },
    android: {
      instances: lim.androidInstances,
      open: async (instance: Instance) => {
        const client = await createInstanceClient(connection(instance));
        return toDevice(client, createAndroidTools(client, resolveApp('android')));
      },
      tools: (): Record<string, Tool> => ({
        createAndroidEmulator: tool({
          description:
            'Create an Android emulator, install any apps given, and wait until it is ready. Returns its instanceId.',
          inputSchema: createInput,
          execute: async (input) => adopt('android', await lim.androidInstances.create(createBody(input))),
        }),
        ...withInstanceId('android', androidToolDefinitions, connect),
      }),
    },
    macos: {
      instances: lim.macosInstances,
      open: async (instance: Instance) => {
        const client = await lim.macosInstances.createClient(connection(instance));
        return toDevice(client, createMacosTools(client, resolveApp('macos')));
      },
      tools: (): Record<string, Tool> => ({
        createMacosInstance: tool({
          description:
            'Create a macOS virtual machine and wait until it is ready. Returns its instanceId. macOS is enabled per organization, and creation fails with a message where it is not.',
          inputSchema: createInput.omit({ apps: true }),
          execute: async (input) => adopt('macos', await lim.macosInstances.create(createBody(input))),
        }),
        ...withInstanceId('macos', macosToolDefinitions, connect),
      }),
    },
  };

  async function readyInstance(instanceId: string, abortSignal: AbortSignal): Promise<Instance> {
    const deadline = Date.now() + READY_TIMEOUT_MS;
    for (;;) {
      const instance: Instance = await platforms[enabledPlatformOf(instanceId)].instances.get(instanceId, {
        signal: abortSignal,
      });
      const { state, terminationReason, errorMessage } = instance.status;
      if (state === 'ready') return instance;
      if (state !== 'creating' && state !== 'assigned') {
        const why = [terminationReason, errorMessage].filter(Boolean).join(': ');
        throw new Error(`${instanceId} is ${state}${why ? ` (${why})` : ''}. Create a new one.`);
      }
      if (Date.now() >= deadline) {
        throw new Error(`${instanceId} is still ${state}. Check it later with getInstance.`);
      }
      await sleep(READY_POLL_MS, abortSignal);
    }
  }

  // One connection per device, opened on first use and shared by every call.
  const devices = new Map<string, Promise<Device>>();
  // Devices the model created and has not deleted, which close() deletes.
  const created = new Set<string>();
  // Create responses not yet used. The first connection uses one instead of looking the device up.
  const createResponses = new Map<string, Instance>();
  // Aborted by close(), so a connection still waiting for its device stops.
  const closing = new AbortController();
  let closed = false;

  async function connect(instanceId: string, abortSignal: AbortSignal | undefined): Promise<Device> {
    const closedError = () => new Error('These Limrun tools are closed.');
    if (closed) throw closedError();
    const cached = devices.get(instanceId);
    if (cached) {
      const open = await cached.catch(() => undefined);
      // close() may have run while this call waited; a new connection would then never be closed.
      if (closed) throw closedError();
      if (open?.alive()) return open;
      // Another call may have replaced the dead connection while this one waited.
      const current = devices.get(instanceId);
      if (current && current !== cached) return current;
      open?.disconnect();
      devices.delete(instanceId);
    }
    const { open } = platforms[enabledPlatformOf(instanceId)];
    const response = createResponses.get(instanceId);
    createResponses.delete(instanceId);
    const opening = (async () => {
      const signal = abortSignal ? AbortSignal.any([abortSignal, closing.signal]) : closing.signal;
      const device = await open(response ?? (await readyInstance(instanceId, signal)));
      // close() may have run while this connection opened; nobody would disconnect it then.
      if (closed) {
        device.disconnect();
        throw closedError();
      }
      return device;
    })();
    devices.set(instanceId, opening);
    // A failed connection is forgotten so the next call can retry it.
    opening.catch(() => {
      if (devices.get(instanceId) === opening) devices.delete(instanceId);
    });
    return opening;
  }

  function disconnect(instanceId: string) {
    devices.get(instanceId)?.then(
      (device) => device.disconnect(),
      () => {},
    );
    devices.delete(instanceId);
  }

  async function deleteInstance(instanceId: string) {
    disconnect(instanceId);
    try {
      await platforms[enabledPlatformOf(instanceId)].instances.delete(instanceId);
    } catch (error) {
      // Already gone, which is what deleting asks for.
      if (!(error instanceof NotFoundError)) throw error;
    }
    created.delete(instanceId);
    createResponses.delete(instanceId);
  }

  async function adopt(platform: Platform, instance: Instance): Promise<InstanceSummary> {
    // A create that finishes after close() would leave a device nobody deletes.
    if (closed) {
      await deleteInstance(instance.metadata.id);
      throw new Error(
        'These Limrun tools were closed while the device was being created, so it was deleted.',
      );
    }
    created.add(instance.metadata.id);
    createResponses.set(instance.metadata.id, instance);
    return summarize(platform, instance);
  }

  async function list(platform: Platform): Promise<Instance[]> {
    try {
      const page = await platforms[platform].instances.list({
        state: 'creating,assigned,ready',
        limit: LIST_LIMIT,
      });
      return page.getPaginatedItems();
    } catch (error) {
      // macOS is enabled per organization; elsewhere its list is forbidden, which means none.
      if (platform === 'macos' && error instanceof PermissionDeniedError) return [];
      throw error;
    }
  }

  const tools = {
    getInstance: tool({
      description:
        "Read a device's state, such as creating, ready, or failed, and the error message of a device that failed to start.",
      inputSchema: z.object({ instanceId: instanceIdInput }),
      execute: async ({ instanceId }) => {
        const platform = enabledPlatformOf(instanceId);
        return summarize(platform, await platforms[platform].instances.get(instanceId));
      },
    }),

    listInstances: tool({
      description: `List the ${enabledKinds} in the organization that are starting or ready, the newest ${LIST_LIMIT} of each.`,
      inputSchema: z.object({}),
      execute: async () => {
        const lists = await Promise.all(
          enabled.map(async (platform) =>
            (await list(platform)).map((instance) => summarize(platform, instance)),
          ),
        );
        return {
          instances: lists.flat(),
          truncated: lists.some((instances) => instances.length >= LIST_LIMIT),
        };
      },
    }),

    deleteInstance: tool({
      description: `Delete ${orList.format(enabled.map((p) => deviceKind[p].one))} by instanceId.`,
      inputSchema: z.object({ instanceId: instanceIdInput }),
      execute: async ({ instanceId }) => {
        await deleteInstance(instanceId);
        return { deleted: instanceId };
      },
    }),

    listUploadedApps: tool({
      description:
        'List the apps uploaded to Limrun that the create tools and installApp tools can install by name, with the platform each is built for.',
      inputSchema: z.object({
        namePrefix: z.string().min(1).optional().describe('Only list apps whose names start with this.'),
      }),
      execute: async ({ namePrefix }) => {
        const limit = 100;
        const assets = await lim.assets.list({
          kindFilter: 'App',
          includeAppStore: true,
          limit,
          ...(namePrefix && { namePrefixFilter: namePrefix }),
        });
        return {
          apps: assets.map(({ name, platform }) => ({ name, ...(platform && { platform }) })),
          truncated: assets.length === limit,
        };
      },
    }),

    ...Object.assign({}, ...enabled.map((platform) => platforms[platform].tools())),
  } as LimrunToolSet<P>;

  return {
    tools,
    async close() {
      closed = true;
      closing.abort(new Error('These Limrun tools are closed.'));
      const leftover = [...created];
      for (const instanceId of [...devices.keys()]) disconnect(instanceId);
      const results = await Promise.allSettled(leftover.map(deleteInstance));
      const failed = leftover.flatMap((instanceId, i) => {
        const result = results[i]!;
        return result.status === 'rejected' ? [{ instanceId, reason: result.reason }] : [];
      });
      if (failed.length) {
        throw new AggregateError(
          failed.map((f) => f.reason),
          `Could not delete ${failed
            .map((f) => f.instanceId)
            .join(', ')}. They keep running until their inactivity timeout.`,
        );
      }
    },
  };
}
