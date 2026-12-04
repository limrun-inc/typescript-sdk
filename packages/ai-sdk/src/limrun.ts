import Limrun, { createInstanceClient, Ios, type InstanceClient, type MacosClient } from '@limrun/api';
import { tool, type Tool } from 'ai';
import { z } from 'zod';
import { createAndroidTools, type AndroidTools } from './android.js';
import { createIosTools, type IosTools } from './ios.js';
import { createMacosTools, type MacosTools } from './macos.js';
import type { NoInput, ResolveApp } from './shared.js';

type Platform = 'ios' | 'android' | 'macos';

type WithInstanceId<T, Prefix extends string> = {
  [K in keyof T as `${Prefix}${Capitalize<K & string>}`]: T[K] extends Tool<infer I, infer O> ?
    Tool<I & { instanceId: string }, O>
  : never;
};

type InstanceSummary = { instanceId: string; platform: Platform; state: string; region: string };
type CreateInput = { apps?: string[]; inactivityTimeout?: string };
type UploadedApp = { name: string; platform?: string };

/** Tools in {@link LimrunTools.tools}. */
export type LimrunToolSet = WithInstanceId<IosTools, 'ios'> &
  WithInstanceId<AndroidTools, 'android'> &
  WithInstanceId<MacosTools, 'macos'> & {
    createIosSimulator: Tool<CreateInput, InstanceSummary>;
    createAndroidEmulator: Tool<CreateInput, InstanceSummary>;
    createMacosInstance: Tool<{ inactivityTimeout?: string }, InstanceSummary>;
    listInstances: Tool<NoInput, { instances: InstanceSummary[] }>;
    deleteInstance: Tool<{ instanceId: string }, { deleted: string }>;
    listUploadedApps: Tool<{ namePrefix?: string }, { apps: UploadedApp[]; truncated: boolean }>;
  };

/** Returned by {@link limrunTools}. */
export type LimrunTools = {
  tools: LimrunToolSet;
  /**
   * Disconnects from every device the tools connected to, and deletes the devices the model
   * created and did not delete.
   */
  close(): Promise<void>;
};

type Instance = {
  metadata: { id: string };
  spec: { region: string };
  status: { state: string; apiUrl?: string; token?: string };
};

// A client stops reconnecting after a few failed attempts, so a dead one is replaced.
type Device = { tools: Record<string, Tool>; alive(): boolean; disconnect(): void };

function toDevice<C extends { getConnectionState(): string; disconnect(): void }>(
  client: C,
  tools: Record<string, Tool>,
): Device {
  return {
    tools,
    alive: () => client.getConnectionState() !== 'disconnected',
    disconnect: () => client.disconnect(),
  };
}

function connection(instance: Instance) {
  const { apiUrl, token } = instance.status;
  if (!apiUrl || !token) {
    throw new Error(
      `Instance ${instance.metadata.id} is ${instance.status.state} and has no device connection.`,
    );
  }
  return { apiUrl, token };
}

const deviceKind = {
  ios: 'an iOS simulator',
  android: 'an Android emulator',
  macos: 'a macOS virtual machine',
} satisfies Record<Platform, string>;

function platformOf(instanceId: string): Platform {
  for (const platform of ['ios', 'android', 'macos'] as const) {
    if (instanceId.startsWith(`${platform}_`)) return platform;
  }
  throw new Error(`${instanceId} is not an instance ID. IDs start with ios_, android_, or macos_.`);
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

const instanceIdInput = z.string().describe('The instance to act on, from a create tool or listInstances.');

function createBody({ apps, inactivityTimeout }: CreateInput) {
  return {
    wait: true as const,
    spec: {
      ...(apps?.length && {
        initialAssets: apps.map((app) =>
          app.startsWith('https://') ?
            { kind: 'App' as const, source: 'URL' as const, url: app }
          : { kind: 'App' as const, source: 'AssetName' as const, assetName: app },
        ),
      }),
      ...(inactivityTimeout && { inactivityTimeout }),
    },
  };
}

/**
 * Wraps each per-device tool so it takes an instanceId and runs on that device's tool set.
 * The schemas and model output stay those of the per-device tools.
 */
function withInstanceId(
  prefix: Platform,
  template: Record<string, Tool>,
  device: (instanceId: string) => Promise<Device>,
): Record<string, Tool> {
  return Object.fromEntries(
    Object.entries(template).map(([name, base]) => [
      prefix + name[0]!.toUpperCase() + name.slice(1),
      tool({
        description: base.description,
        inputSchema: (base.inputSchema as z.ZodObject).extend({ instanceId: instanceIdInput }),
        execute: async ({ instanceId, ...input }: { instanceId: string }, options) => {
          const platform = platformOf(instanceId);
          if (platform !== prefix) {
            throw new Error(`${instanceId} is ${deviceKind[platform]}, not ${deviceKind[prefix]}.`);
          }
          return (await device(instanceId)).tools[name]!.execute!(input, options);
        },
        ...(base.toModelOutput && { toModelOutput: base.toModelOutput }),
      } as Tool),
    ]),
  );
}

/**
 * Returns Vercel AI SDK tools that let the model create, list, drive and delete iOS
 * simulators, Android emulators and macOS virtual machines in your organization.
 *
 * The model acts with the API key of `lim` on every instance the key can reach.
 *
 * @param lim A Limrun client. Defaults to one that reads `LIM_API_KEY`.
 */
export function limrunTools(lim: Limrun = new Limrun()): LimrunTools {
  // Signs an uploaded app's name with the API key, since a device's own token may not
  // be allowed to read the organization's uploads.
  const resolveApp: ResolveApp = async (app) => {
    if (app.startsWith('https://')) return app;
    const [asset] = await lim.assets.list({
      nameFilter: app,
      includeAppStore: true,
      includeDownloadUrl: true,
    });
    if (!asset?.signedDownloadUrl) {
      throw new Error(`No uploaded app is named ${app}. listUploadedApps shows the names.`);
    }
    return asset.signedDownloadUrl;
  };

  const platforms = {
    ios: {
      instances: lim.iosInstances,
      open: async (instance: Instance): Promise<Device> => {
        const client = await Ios.createInstanceClient(connection(instance));
        return toDevice(client, createIosTools(client, resolveApp));
      },
    },
    android: {
      instances: lim.androidInstances,
      open: async (instance: Instance): Promise<Device> => {
        const client = await createInstanceClient(connection(instance));
        return toDevice(client, createAndroidTools(client, resolveApp));
      },
    },
    macos: {
      instances: lim.macosInstances,
      open: async (instance: Instance): Promise<Device> => {
        const client = await lim.macosInstances.createClient(connection(instance));
        return toDevice(client, createMacosTools(client, resolveApp));
      },
    },
  };

  // One connection per device, opened on first use and shared by every call.
  const devices = new Map<string, Promise<Device>>();
  // Devices the model created and has not deleted, which close() deletes.
  const created = new Set<string>();
  let closed = false;

  async function connect(instanceId: string, instance?: Instance): Promise<Device> {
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
    const { instances, open } = platforms[platformOf(instanceId)];
    const opening = (async () => open(instance ?? (await instances.get(instanceId))))();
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
    const platform = platformOf(instanceId);
    disconnect(instanceId);
    try {
      await platforms[platform].instances.delete(instanceId);
    } catch (error) {
      // Already gone, which is what deleting asks for.
      if ((error as { status?: number }).status !== 404) throw error;
    }
    created.delete(instanceId);
  }

  async function adopt(platform: Platform, instance: Instance): Promise<InstanceSummary> {
    const instanceId = instance.metadata.id;
    // A create that finishes after close() would leave a device nobody deletes.
    if (closed) {
      await deleteInstance(instanceId);
      throw new Error(
        'These Limrun tools were closed while the device was being created, so it was deleted.',
      );
    }
    created.add(instanceId);
    // Connect now to save a lookup later. A failure surfaces on first use, and the model
    // still learns the ID so it does not create another device.
    connect(instanceId, instance).catch(() => {});
    return {
      instanceId,
      platform,
      state: instance.status.state,
      region: instance.spec.region,
    };
  }

  async function list(platform: Platform): Promise<InstanceSummary[]> {
    const summaries: InstanceSummary[] = [];
    try {
      for await (const instance of platforms[platform].instances.list({ state: 'creating,assigned,ready' })) {
        summaries.push({
          instanceId: instance.metadata.id,
          platform,
          state: instance.status.state,
          region: instance.spec.region,
        });
      }
    } catch (error) {
      // macOS is enabled per organization; elsewhere its list is forbidden, which means none.
      if (platform === 'macos' && (error as { status?: number }).status === 403) return [];
      throw error;
    }
    return summaries;
  }

  // Templates only supply schemas and descriptions; their clients are never called.
  const template = <T>(tools: T) => tools as unknown as Record<string, Tool>;
  const resolveNever: ResolveApp = () => Promise.reject(new Error('unreachable'));

  const tools = {
    createIosSimulator: tool({
      description:
        'Create an iOS simulator, install any apps given, and wait until it is ready. Returns its instanceId.',
      inputSchema: z.object({ apps: appsInput, inactivityTimeout: inactivityTimeoutInput }),
      execute: async (input) => adopt('ios', await lim.iosInstances.create(createBody(input))),
    }),

    createAndroidEmulator: tool({
      description:
        'Create an Android emulator, install any apps given, and wait until it is ready. Returns its instanceId.',
      inputSchema: z.object({ apps: appsInput, inactivityTimeout: inactivityTimeoutInput }),
      execute: async (input) => adopt('android', await lim.androidInstances.create(createBody(input))),
    }),

    createMacosInstance: tool({
      description:
        'Create a macOS virtual machine and wait until it is ready. Returns its instanceId. macOS is enabled per organization, and creation fails with a message where it is not.',
      inputSchema: z.object({ inactivityTimeout: inactivityTimeoutInput }),
      execute: async (input) => adopt('macos', await lim.macosInstances.create(createBody(input))),
    }),

    listInstances: tool({
      description:
        'List the iOS simulators, Android emulators and macOS virtual machines in the organization that are starting or ready.',
      inputSchema: z.object({}),
      execute: async () => ({
        instances: (await Promise.all([list('ios'), list('android'), list('macos')])).flat(),
      }),
    }),

    deleteInstance: tool({
      description: 'Delete an iOS simulator, Android emulator or macOS virtual machine by instanceId.',
      inputSchema: z.object({ instanceId: z.string() }),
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

    ...withInstanceId('ios', template(createIosTools({} as Ios.InstanceClient, resolveNever)), connect),
    ...withInstanceId('android', template(createAndroidTools({} as InstanceClient, resolveNever)), connect),
    ...withInstanceId('macos', template(createMacosTools({} as MacosClient, resolveNever)), connect),
  } as LimrunToolSet;

  return {
    tools,
    async close() {
      closed = true;
      const leftover = [...created];
      for (const instanceId of [...devices.keys()]) disconnect(instanceId);
      await Promise.all(leftover.map(deleteInstance));
    },
  };
}
