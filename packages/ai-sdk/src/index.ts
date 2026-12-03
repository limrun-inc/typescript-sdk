import Limrun, { createInstanceClient, Ios } from '@limrun/api';
import type {
  AndroidSelector,
  FindElementResult,
  InstanceClient,
  LaunchAppMode,
  LaunchAppResult,
  OpenUrlResult,
  PressKeyResult,
  ScrollDirection,
  ScrollResult,
  SetTextResult,
  TapResult,
} from '@limrun/api';
import { tool, type Tool } from 'ai';
import { z } from 'zod';

// iosTools and androidTools bind their tools to one device client that the caller
// created and owns, so the model can drive only that device. limrunTools instead
// lets the model create, drive and delete any instance in the organization. Tool
// names and inputs follow the @limrun/api client methods.

type Screenshot = { base64: string; mediaType: string };
type NoInput = Record<string, never>;
type AppSummary = { bundleId: string; name: string; installType: string };
type ElementTarget = { selector?: AndroidSelector; x?: number; y?: number };

// The return types are spelled out so the published declarations name the AI SDK's
// Tool type instead of inlining its expanded shape, which projects that enable
// exactOptionalPropertyTypes cannot assign to a ToolSet.

/** Tools from {@link iosTools}. */
export type IosTools = {
  screenshot: Tool<NoInput, { screenshot: Screenshot; width: number; height: number; elementTree: string }>;
  performActions: Tool<{ actions: Ios.PerformAction[] }, Ios.PerformActionsResult>;
  openUrl: Tool<{ url: string }, { opened: string }>;
  listApps: Tool<NoInput, { apps: AppSummary[] }>;
  launchApp: Tool<{ bundleId: string; mode?: LaunchAppMode }, { launched: string }>;
  terminateApp: Tool<{ bundleId: string }, { terminated: string }>;
  appLogTail: Tool<{ bundleId: string; lines: number }, { logs: string }>;
};

/** Tools from {@link androidTools}. */
export type AndroidTools = {
  screenshot: Tool<NoInput, { screenshot: Screenshot; elementTree: string }>;
  tap: Tool<ElementTarget, TapResult>;
  setText: Tool<ElementTarget & { text: string }, SetTextResult>;
  pressKey: Tool<{ key: string; modifiers?: string[] }, PressKeyResult>;
  scrollScreen: Tool<{ direction: ScrollDirection; amount?: number }, ScrollResult>;
  scrollElement: Tool<ElementTarget & { direction: ScrollDirection; amount?: number }, ScrollResult>;
  findElement: Tool<{ selector: AndroidSelector; limit?: number }, FindElementResult>;
  openUrl: Tool<{ url: string }, OpenUrlResult>;
  listApps: Tool<NoInput, { apps: AppSummary[] }>;
  launchApp: Tool<{ packageName: string; mode?: LaunchAppMode }, LaunchAppResult>;
  terminateApp: Tool<{ packageName: string }, { terminated: string }>;
};

/** Sends the screenshot to the model as an image and the rest of the output as JSON text. */
function screenshotToModel({ screenshot, ...rest }: { screenshot: Screenshot }) {
  return {
    type: 'content' as const,
    value: [
      { type: 'text' as const, text: JSON.stringify(rest) },
      {
        type: 'file' as const,
        mediaType: screenshot.mediaType,
        data: { type: 'data' as const, data: screenshot.base64 },
      },
    ],
  };
}

/** Drops app icons, which are base64 images the model has no use for. */
function appSummaries(apps: AppSummary[]): { apps: AppSummary[] } {
  return { apps: apps.map(({ bundleId, name, installType }) => ({ bundleId, name, installType })) };
}

const launchMode = z
  .enum(['ForegroundIfRunning', 'RelaunchIfRunning'])
  .optional()
  .describe('ForegroundIfRunning (default) brings a running app forward; RelaunchIfRunning restarts it.');

const direction = z.enum(['up', 'down', 'left', 'right']);

const iosSelector = z
  .object({
    AXUniqueId: z.string().optional().describe('Exact accessibilityIdentifier.'),
    AXLabel: z.string().optional().describe('Exact accessibility label.'),
    AXLabelContains: z.string().optional().describe('Case-insensitive substring of the accessibility label.'),
    type: z.string().optional().describe('Element type, such as Button or TextField.'),
    title: z.string().optional().describe('Exact title.'),
    titleContains: z.string().optional().describe('Case-insensitive substring of the title.'),
    AXValue: z.string().optional().describe('Exact accessibility value.'),
  })
  .describe('Matches accessibility elements from the element tree. Every field given must match.');

const touch = {
  x: z.number(),
  y: z.number(),
  x2: z.number().optional().describe('Second finger x, for two-finger gestures.'),
  y2: z.number().optional().describe('Second finger y, for two-finger gestures.'),
  screenWidth: z.number().optional(),
  screenHeight: z.number().optional(),
};

// Annotated with the SDK type so a change to Ios.PerformAction fails the build here.
const iosAction: z.ZodType<Ios.PerformAction> = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('tap'),
    x: z.number(),
    y: z.number(),
    screenWidth: z.number().optional(),
    screenHeight: z.number().optional(),
  }),
  z.object({ type: z.literal('tapElement'), selector: iosSelector }),
  z.object({ type: z.literal('incrementElement'), selector: iosSelector }),
  z.object({ type: z.literal('decrementElement'), selector: iosSelector }),
  z.object({ type: z.literal('setElementValue'), text: z.string(), selector: iosSelector }),
  z.object({ type: z.literal('typeText'), text: z.string(), pressEnter: z.boolean().optional() }),
  z.object({ type: z.literal('pressKey'), key: z.string(), modifiers: z.array(z.string()).optional() }),
  z.object({
    type: z.literal('scroll'),
    direction,
    pixels: z.number(),
    coordinate: z
      .tuple([z.number(), z.number()])
      .optional()
      .describe('Start [x, y]. Defaults to the center.'),
    momentum: z.number().optional().describe('0 to 1, how far the scroll coasts.'),
  }),
  z.object({ type: z.literal('toggleKeyboard') }),
  z.object({ type: z.literal('openUrl'), url: z.string() }),
  z.object({
    type: z.literal('setOrientation'),
    orientation: z.enum(['Portrait', 'PortraitUpsideDown', 'LandscapeLeft', 'LandscapeRight']),
  }),
  z.object({ type: z.literal('wait'), durationMs: z.number() }),
  z.object({ type: z.literal('touchDown'), ...touch }),
  z.object({ type: z.literal('touchMove'), ...touch }),
  z.object({ type: z.literal('touchUp'), ...touch }),
  z.object({ type: z.literal('keyDown'), keyCode: z.number() }),
  z.object({ type: z.literal('keyUp'), keyCode: z.number() }),
  z.object({
    type: z.literal('buttonDown'),
    button: z.string().describe('home, lock, side, applePay, softwareKeyboard, volumeUp, or volumeDown.'),
  }),
  z.object({
    type: z.literal('buttonUp'),
    button: z.string().describe('home, lock, side, applePay, softwareKeyboard, volumeUp, or volumeDown.'),
  }),
  z.object({
    type: z.literal('usageDown'),
    usagePage: z
      .number()
      .describe('HID usage page. Page 7 is the keyboard, page 12 (0x0C) consumer controls.'),
    usage: z.number(),
  }),
  z.object({
    type: z.literal('usageUp'),
    usagePage: z
      .number()
      .describe('HID usage page. Page 7 is the keyboard, page 12 (0x0C) consumer controls.'),
    usage: z.number(),
  }),
]);

/**
 * Returns Vercel AI SDK tools that drive one iOS simulator.
 *
 * @param client An iOS instance client from `Ios.createInstanceClient`. The caller connects and disconnects it.
 */
export function iosTools(client: Ios.InstanceClient): IosTools {
  return {
    screenshot: tool({
      description:
        'Take a screenshot of the iOS simulator and read its accessibility element tree. Call it before acting so actions target what is on screen, and after acting to check the result. The tree may not list every visible element.',
      inputSchema: z.object({}),
      execute: async () => {
        const { base64, width, height } = await client.screenshot();
        const elementTree = await client.elementTreeRaw();
        return { screenshot: { base64, mediaType: 'image/jpeg' }, width, height, elementTree };
      },
      toModelOutput: ({ output }) => screenshotToModel(output),
    }),

    performActions: tool({
      description:
        'Run a list of actions on the iOS simulator in order. The list stops at the first action that fails. Prefer tapElement with a selector from the element tree over tap with coordinates. Add a wait before the next screenshot when the screen needs time to change.',
      inputSchema: z.object({ actions: z.array(iosAction).min(1) }),
      execute: ({ actions }) => client.performActions(actions),
    }),

    openUrl: tool({
      description: 'Open a web URL in Safari, or a deeplink in the app that handles it.',
      inputSchema: z.object({ url: z.string() }),
      execute: async ({ url }) => {
        await client.openUrl(url);
        return { opened: url };
      },
    }),

    listApps: tool({
      description: 'List the apps installed on the iOS simulator.',
      inputSchema: z.object({}),
      execute: async () => appSummaries(await client.listApps()),
    }),

    launchApp: tool({
      description: 'Launch an installed app by bundle ID.',
      inputSchema: z.object({ bundleId: z.string(), mode: launchMode }),
      execute: async ({ bundleId, mode }) => {
        await client.launchApp(bundleId, mode);
        return { launched: bundleId };
      },
    }),

    terminateApp: tool({
      description: 'Stop a running app by bundle ID.',
      inputSchema: z.object({ bundleId: z.string() }),
      execute: async ({ bundleId }) => {
        await client.terminateApp(bundleId);
        return { terminated: bundleId };
      },
    }),

    appLogTail: tool({
      description: "Read the last lines of an app's combined stdout and stderr.",
      inputSchema: z.object({ bundleId: z.string(), lines: z.number().int().min(1).max(1000).default(200) }),
      execute: async ({ bundleId, lines }) => ({ logs: await client.appLogTail(bundleId, lines) }),
    }),
  };
}

const androidSelector = z
  .object({
    resourceId: z.string().optional().describe('The resource-id attribute.'),
    text: z.string().optional().describe('The text attribute.'),
    contentDesc: z.string().optional().describe('The content-desc attribute.'),
    className: z.string().optional().describe('The class attribute.'),
    packageName: z.string().optional().describe('The package attribute.'),
    index: z.number().optional().describe('The index attribute.'),
    clickable: z.boolean().optional(),
    enabled: z.boolean().optional(),
    focused: z.boolean().optional(),
    boundsContains: z
      .object({ x: z.number(), y: z.number() })
      .optional()
      .describe('Matches an element whose bounds contain this point.'),
  })
  .describe('Matches nodes of the UIAutomator XML. Every field given must match.');

const target = {
  selector: androidSelector.optional(),
  x: z.number().optional(),
  y: z.number().optional(),
};

async function androidScreenshot(client: InstanceClient): Promise<Screenshot> {
  const { dataUri } = await client.screenshot();
  const match = /^data:([^;]+);base64,(.*)$/s.exec(dataUri);
  if (!match) throw new Error('The emulator returned a screenshot that is not a base64 data URI.');
  return { mediaType: match[1]!, base64: match[2]! };
}

/**
 * Returns Vercel AI SDK tools that drive one Android emulator.
 *
 * @param client An Android instance client from `createInstanceClient`. The caller connects and disconnects it.
 */
export function androidTools(client: InstanceClient): AndroidTools {
  return {
    screenshot: tool({
      description:
        'Take a screenshot of the Android emulator and read its UI hierarchy as UIAutomator XML. Call it before acting so actions target what is on screen, and after acting to check the result.',
      inputSchema: z.object({}),
      execute: async () => {
        const screenshot = await androidScreenshot(client);
        const { xml } = await client.getElementTree();
        return { screenshot, elementTree: xml };
      },
      toModelOutput: ({ output }) => screenshotToModel(output),
    }),

    tap: tool({
      description: 'Tap an element by selector, or a point by x and y. Give one of the two.',
      inputSchema: z.object(target),
      execute: (input) => client.tap(input),
    }),

    setText: tool({
      description:
        'Type text into the element matched by selector or at x and y. Without a target, types into the focused field.',
      inputSchema: z.object({ text: z.string(), ...target }),
      execute: ({ text, ...input }) =>
        client.setText(input.selector || input.x !== undefined ? input : undefined, text),
    }),

    pressKey: tool({
      description: 'Press a key, such as BACK, HOME, ENTER, or TAB, optionally with modifiers such as shift.',
      inputSchema: z.object({ key: z.string(), modifiers: z.array(z.string()).optional() }),
      execute: ({ key, modifiers }) => client.pressKey(key, modifiers),
    }),

    scrollScreen: tool({
      description: 'Scroll the whole screen.',
      inputSchema: z.object({ direction, amount: z.number().optional() }),
      execute: ({ direction, amount }) => client.scrollScreen(direction, amount),
    }),

    scrollElement: tool({
      description: 'Scroll inside the container matched by selector or at x and y.',
      inputSchema: z.object({ direction, amount: z.number().optional(), ...target }),
      execute: ({ direction, amount, ...input }) => client.scrollElement(input, direction, amount),
    }),

    findElement: tool({
      description: 'Find the elements that match a selector. Use it to check a selector before acting on it.',
      inputSchema: z.object({ selector: androidSelector, limit: z.number().int().min(1).optional() }),
      execute: ({ selector, limit }) => client.findElement(selector, limit),
    }),

    openUrl: tool({
      description: 'Open a URL or deeplink.',
      inputSchema: z.object({ url: z.string() }),
      execute: ({ url }) => client.openUrl(url),
    }),

    listApps: tool({
      description: 'List the launchable apps on the Android emulator. bundleId is the package name.',
      inputSchema: z.object({}),
      execute: async () => appSummaries(await client.listApps()),
    }),

    launchApp: tool({
      description: 'Launch an installed app by package name.',
      inputSchema: z.object({ packageName: z.string(), mode: launchMode }),
      execute: ({ packageName, mode }) => client.launchApp(packageName, { mode }),
    }),

    terminateApp: tool({
      description: 'Force-stop an app by package name.',
      inputSchema: z.object({ packageName: z.string() }),
      execute: async ({ packageName }) => {
        await client.terminateApp(packageName);
        return { terminated: packageName };
      },
    }),
  };
}

type WithInstanceId<T, Prefix extends string> = {
  [K in keyof T as `${Prefix}${Capitalize<K & string>}`]: T[K] extends Tool<infer I, infer O> ?
    Tool<I & { instanceId: string }, O>
  : never;
};

type InstanceSummary = { instanceId: string; platform: 'ios' | 'android'; state: string; region: string };

/** Tools in {@link LimrunTools.tools}. */
export type LimrunToolSet = WithInstanceId<IosTools, 'ios'> &
  WithInstanceId<AndroidTools, 'android'> & {
    createIosSimulator: Tool<NoInput, InstanceSummary>;
    createAndroidEmulator: Tool<NoInput, InstanceSummary>;
    listInstances: Tool<NoInput, { instances: InstanceSummary[] }>;
    deleteInstance: Tool<{ instanceId: string }, { deleted: string }>;
  };

/** Returned by {@link limrunTools}. */
export type LimrunTools = {
  tools: LimrunToolSet;
  /** Disconnects every device client the tools opened. It does not delete instances. */
  close(): void;
};

type Instance = {
  metadata: { id: string };
  spec: { region: string };
  status: { state: string; apiUrl?: string; token?: string };
};

function summary(platform: 'ios' | 'android', instance: Instance): InstanceSummary {
  return {
    instanceId: instance.metadata.id,
    platform,
    state: instance.status.state,
    region: instance.spec.region,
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

/**
 * Wraps each per-device tool so it takes an instanceId and runs on that instance's
 * tool set. The schemas and model output stay those of the per-device tools.
 */
function withInstanceId(
  prefix: string,
  template: Record<string, Tool>,
  toolsFor: (instanceId: string) => Promise<Record<string, Tool>>,
): Record<string, Tool> {
  const instanceId = z
    .string()
    .describe('The instance to act on, from createIosSimulator, createAndroidEmulator or listInstances.');
  return Object.fromEntries(
    Object.entries(template).map(([name, base]) => [
      prefix + name[0]!.toUpperCase() + name.slice(1),
      tool({
        description: base.description,
        inputSchema: (base.inputSchema as z.ZodObject).extend({ instanceId }),
        execute: async ({ instanceId, ...input }: { instanceId: string }, options) =>
          (await toolsFor(instanceId))[name]!.execute!(input, options),
        ...(base.toModelOutput && { toModelOutput: base.toModelOutput }),
      } as Tool),
    ]),
  );
}

/**
 * Returns Vercel AI SDK tools that let the model create, list, drive and delete iOS
 * simulators and Android emulators in your organization.
 *
 * The model acts with the API key of `lim` on every instance the key can reach.
 * Instances the model does not delete stop after their inactivity timeout.
 *
 * @param lim A Limrun client. Defaults to one that reads `LIM_API_KEY`.
 */
export function limrunTools(lim: Limrun = new Limrun()): LimrunTools {
  // One connection per instance, opened on first use and shared by every call.
  const ios = new Map<string, Promise<Ios.InstanceClient>>();
  const android = new Map<string, Promise<InstanceClient>>();

  function connect<C>(clients: Map<string, Promise<C>>, instanceId: string, open: () => Promise<C>) {
    let client = clients.get(instanceId);
    if (!client) {
      client = open();
      // A failed connection is forgotten so the next call can retry it.
      client.catch(() => clients.delete(instanceId));
      clients.set(instanceId, client);
    }
    return client;
  }

  const iosClient = (instanceId: string, instance?: Instance) =>
    connect(ios, instanceId, async () =>
      Ios.createInstanceClient(connection(instance ?? (await lim.iosInstances.get(instanceId)))),
    );

  const androidClient = (instanceId: string, instance?: Instance) =>
    connect(android, instanceId, async () =>
      createInstanceClient(connection(instance ?? (await lim.androidInstances.get(instanceId)))),
    );

  function disconnect(clients: Map<string, Promise<{ disconnect(): void }>>, instanceId: string) {
    clients.get(instanceId)?.then(
      (client) => client.disconnect(),
      () => {},
    );
    clients.delete(instanceId);
  }

  // Templates only supply schemas and descriptions; their clients are never called.
  const iosTemplate = iosTools({} as Ios.InstanceClient) as unknown as Record<string, Tool>;
  const androidTemplate = androidTools({} as InstanceClient) as unknown as Record<string, Tool>;

  const tools = {
    createIosSimulator: tool({
      description: 'Create an iOS simulator and wait until it is ready. Returns its instanceId.',
      inputSchema: z.object({}),
      execute: async () => {
        const instance = await lim.iosInstances.create({ wait: true });
        await iosClient(instance.metadata.id, instance);
        return summary('ios', instance);
      },
    }),

    createAndroidEmulator: tool({
      description: 'Create an Android emulator and wait until it is ready. Returns its instanceId.',
      inputSchema: z.object({}),
      execute: async () => {
        const instance = await lim.androidInstances.create({ wait: true });
        await androidClient(instance.metadata.id, instance);
        return summary('android', instance);
      },
    }),

    listInstances: tool({
      description:
        'List the iOS simulators and Android emulators in the organization that are starting or ready.',
      inputSchema: z.object({}),
      execute: async () => {
        const state = 'creating,assigned,ready';
        const [iosPage, androidPage] = await Promise.all([
          lim.iosInstances.list({ state }),
          lim.androidInstances.list({ state }),
        ]);
        return {
          instances: [
            ...iosPage.getPaginatedItems().map((instance) => summary('ios', instance)),
            ...androidPage.getPaginatedItems().map((instance) => summary('android', instance)),
          ],
        };
      },
    }),

    deleteInstance: tool({
      description: 'Delete an iOS simulator or Android emulator by instanceId.',
      inputSchema: z.object({ instanceId: z.string() }),
      execute: async ({ instanceId }) => {
        if (instanceId.startsWith('ios_')) {
          disconnect(ios, instanceId);
          await lim.iosInstances.delete(instanceId);
        } else if (instanceId.startsWith('android_')) {
          disconnect(android, instanceId);
          await lim.androidInstances.delete(instanceId);
        } else {
          throw new Error(`${instanceId} is not an iOS simulator or Android emulator instance ID.`);
        }
        return { deleted: instanceId };
      },
    }),

    ...withInstanceId(
      'ios',
      iosTemplate,
      async (instanceId) => iosTools(await iosClient(instanceId)) as unknown as Record<string, Tool>,
    ),
    ...withInstanceId(
      'android',
      androidTemplate,
      async (instanceId) => androidTools(await androidClient(instanceId)) as unknown as Record<string, Tool>,
    ),
  } as LimrunToolSet;

  return {
    tools,
    close() {
      for (const instanceId of [...ios.keys()]) disconnect(ios, instanceId);
      for (const instanceId of [...android.keys()]) disconnect(android, instanceId);
    },
  };
}
