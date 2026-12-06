import type { Ios, LaunchAppMode } from '@limrun/api';
import { tool, type Tool } from 'ai';
import { z } from 'zod';
import {
  appInput,
  appSource,
  appSummaries,
  direction,
  launchMode,
  screenshotOutput,
  recordingDefinitions,
  recordingTools,
  selector,
  tail,
  timeoutSeconds,
  waitMs,
  type AppSummary,
  type CommandOutput,
  type NoInput,
  type ResolveApp,
  type Screenshot,
  type ToolDefinition,
} from './shared.js';

// The return types are spelled out so the published declarations name the AI SDK's
// Tool type instead of inlining its expanded shape, which projects that enable
// exactOptionalPropertyTypes cannot assign to a ToolSet.

/**
 * The accessibility actions of the iOS performActions tool that the simulator runs one at a time,
 * named as on macOS. The client sends them between the batches of the other actions.
 */
export type IosAxAction =
  | { type: 'elementAction'; selector: Ios.AccessibilitySelector; action: Ios.AxStandardAction }
  | { type: 'customElementAction'; selector: Ios.AccessibilitySelector; name: string }
  | { type: 'scrollPage'; selector: Ios.AccessibilitySelector; direction: Ios.AxScrollDirection }
  | { type: 'waitForElement'; selector: Ios.AccessibilitySelector; gone?: boolean; timeoutMs?: number };

/** One action of the iOS performActions tool. */
export type IosAction = Ios.PerformAction | IosAxAction;

/** Tools from {@link iosTools}. */
export type IosTools = {
  screenshot: Tool<NoInput, { screenshot: Screenshot; width: number; height: number; elementTree: string }>;
  performActions: Tool<{ actions: IosAction[] }, Ios.PerformActionsResult>;
  openUrl: Tool<{ url: string }, { opened: string }>;
  installApp: Tool<{ app: string; launchMode?: LaunchAppMode }, { installed: string }>;
  listApps: Tool<NoInput, { apps: AppSummary[] }>;
  launchApp: Tool<{ bundleId: string; mode?: LaunchAppMode }, { launched: string }>;
  terminateApp: Tool<{ bundleId: string }, { terminated: string }>;
  softReset: Tool<{ bundleId: string; strategy?: Ios.SoftResetStrategy }, Ios.SoftResetResult>;
  setPermission: Tool<
    { bundleId: string; service: Ios.PrivacyService; status: Ios.PermissionStatus },
    { set: string }
  >;
  appLogTail: Tool<{ bundleId: string; lines: number }, { logs: string }>;
  deviceInfo: Tool<NoInput, Ios.DeviceInfo>;
  discoverStoreKitConfig: Tool<{ bundleId: string; timeoutSeconds?: number }, Ios.StoreKitDiscoverResult>;
  clearStoreKitConfig: Tool<{ bundleId: string }, { cleared: string }>;
  simctl: Tool<{ args: string[]; timeoutSeconds: number }, CommandOutput>;
  startRecording: Tool<{ quality?: 5 | 6 | 7 | 8 | 9 | 10 }, { recording: true }>;
  stopRecording: Tool<NoInput, { saved: true }>;
};

const touch = {
  x: z.number(),
  y: z.number(),
  x2: z.number().optional().describe('Second finger x, for two-finger gestures.'),
  y2: z.number().optional().describe('Second finger y, for two-finger gestures.'),
  screenWidth: z.number().optional(),
  screenHeight: z.number().optional(),
};

const button = z.string().describe('home, lock, side, applePay, softwareKeyboard, volumeUp, or volumeDown.');
const usagePage = z
  .number()
  .describe('HID usage page. Page 7 is the keyboard, page 12 (0x0C) consumer controls.');

const axStandardActions = [
  'press',
  'increment',
  'decrement',
  'cancel',
  'scrollToVisible',
] as const satisfies readonly Ios.AxStandardAction[];

const axActionTypes = new Set<string>([
  'elementAction',
  'customElementAction',
  'scrollPage',
  'waitForElement',
]);

function isAxAction(action: IosAction): action is IosAxAction {
  return axActionTypes.has(action.type);
}

// Annotated with the SDK types so a change to Ios.PerformAction fails the build here.
const action: z.ZodType<IosAction> = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('tap'),
    x: z.number(),
    y: z.number(),
    screenWidth: z.number().optional(),
    screenHeight: z.number().optional(),
  }),
  z.object({ type: z.literal('tapElement'), selector }),
  z.object({ type: z.literal('incrementElement'), selector }),
  z.object({ type: z.literal('decrementElement'), selector }),
  z.object({ type: z.literal('setElementValue'), text: z.string(), selector }),
  z.object({
    type: z.literal('elementAction'),
    selector,
    action: z
      .enum(axStandardActions)
      .describe(
        "press activates the element without a touch, increment and decrement step a slider, cancel is the element's escape that dismisses a sheet or goes back, scrollToVisible scrolls it on screen.",
      ),
  }),
  z.object({
    type: z.literal('customElementAction'),
    selector,
    name: z.string().describe("One of the element's custom_actions, such as a list row's Delete."),
  }),
  z.object({
    type: z.literal('scrollPage'),
    selector: selector.describe('The scroll view, or an element inside it.'),
    direction: direction.describe('down reveals what is below.'),
  }),
  z.object({
    type: z.literal('waitForElement'),
    selector,
    gone: z.boolean().optional().describe('Wait until no element matches instead.'),
    timeoutMs: z.number().int().min(0).max(60_000).optional().describe('Defaults to 10000.'),
  }),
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
    orientation: z.enum(['Portrait', 'PortraitUpsideDown', 'LandscapeLeft', 'LandscapeRight', 'Landscape']),
  }),
  z.object({ type: z.literal('wait'), durationMs: waitMs }),
  z.object({ type: z.literal('touchDown'), ...touch }),
  z.object({ type: z.literal('touchMove'), ...touch }),
  z.object({ type: z.literal('touchUp'), ...touch }),
  z.object({ type: z.literal('keyDown'), keyCode: z.number() }),
  z.object({ type: z.literal('keyUp'), keyCode: z.number() }),
  z.object({ type: z.literal('buttonDown'), button }),
  z.object({ type: z.literal('buttonUp'), button }),
  z.object({ type: z.literal('usageDown'), usagePage, usage: z.number() }),
  z.object({ type: z.literal('usageUp'), usagePage, usage: z.number() }),
]);

const privacyService = z.enum([
  'calendar',
  'camera',
  'contacts',
  'faceid',
  'health',
  'homekit',
  'medialibrary',
  'microphone',
  'motion',
  'notifications',
  'photos',
  'reminders',
  'siri',
  'speech',
  'usertracking',
]) satisfies z.ZodType<Ios.PrivacyService>;

function performAx(client: Ios.InstanceClient, action: IosAxAction): Promise<unknown> {
  switch (action.type) {
    case 'elementAction':
      return client.axAction(action.selector, action.action);
    case 'customElementAction':
      return client.axCustom(action.selector, action.name);
    case 'scrollPage':
      return client.axScrollPage(action.selector, action.direction);
    case 'waitForElement':
      return client.axWaitForElement(action.selector, {
        ...(action.gone && { gone: true }),
        ...(action.timeoutMs !== undefined && { timeoutMs: action.timeoutMs }),
      });
    default:
      return action satisfies never;
  }
}

/**
 * Runs the batch on the simulator in one call when it holds no accessibility actions. Otherwise
 * sends the runs of other actions as batches and each accessibility action on its own, in order.
 */
async function performActions(
  client: Ios.InstanceClient,
  actions: IosAction[],
): Promise<Ios.PerformActionsResult> {
  if (!actions.some(isAxAction)) return client.performActions(actions as Ios.PerformAction[]);
  const results: Ios.PerformActionResult[] = [];
  let batch: Ios.PerformAction[] = [];
  // Earlier actions already ran when one fails, so the error says how far the list got.
  const fail = (error: unknown, what: string, ran: number): never => {
    const done = ran ? `; actions 1 to ${ran} ran` : '';
    throw new Error(`${what} failed${done}: ${(error as Error).message}`, {
      cause: error,
    });
  };
  const flush = async () => {
    if (!batch.length) return;
    const start = results.length;
    const sent = batch;
    batch = [];
    try {
      results.push(...(await client.performActions(sent)).results);
    } catch (error) {
      const what =
        sent.length === 1 ?
          `Action ${start + 1} of ${actions.length} (${sent[0]!.type})`
        : `One of actions ${start + 1} to ${start + sent.length} of ${actions.length}`;
      fail(error, what, start);
    }
  };
  for (const action of actions) {
    if (!isAxAction(action)) {
      batch.push(action);
      continue;
    }
    await flush();
    try {
      const outcome = await performAx(client, action);
      const element =
        outcome && typeof outcome === 'object' && 'element' in outcome ?
          (outcome as Ios.AxResult).element
        : (outcome as Ios.ElementTreeNode | null);
      results.push({
        type: action.type,
        ...(element?.AXLabel && { elementLabel: element.AXLabel }),
        ...(element?.type && { elementType: element.type }),
      });
    } catch (error) {
      fail(error, `Action ${results.length + 1} of ${actions.length} (${action.type})`, results.length);
    }
  }
  await flush();
  return { results };
}

/** What the model reads and sends for each iOS tool. `limrunTools` adds an instanceId to each. */
export const iosToolDefinitions = {
  screenshot: {
    description:
      'Take a screenshot of the iOS simulator and read its accessibility element tree. Call it before acting so actions target what is on screen, and after acting to check the result. The tree may not list every visible element.',
    inputSchema: z.object({}),
    toModelOutput: screenshotOutput,
  },
  performActions: {
    description:
      "Run a list of actions on the iOS simulator in order. The list stops at the first action that fails. Prefer tapElement or elementAction with a selector from the element tree over tap with coordinates; a selector must match exactly one element. Use customElementAction for a row's swipe actions, such as Delete. Use waitForElement, or a wait, before the next screenshot when the screen needs time to change.",
    inputSchema: z.object({ actions: z.array(action).min(1) }),
  },
  openUrl: {
    description: 'Open a web URL in Safari, or a deeplink in the app that handles it.',
    inputSchema: z.object({ url: z.string() }),
  },
  installApp: {
    description:
      'Install an app on the iOS simulator. The archive is a zip or tar.gz of a simulator .app folder. Returns its bundle ID.',
    inputSchema: z.object({
      app: appInput,
      launchMode: launchMode.describe(
        'Launch the app after installing it: ForegroundIfRunning, or RelaunchIfRunning to restart it. Omit to only install.',
      ),
    }),
  },
  listApps: {
    description: 'List the apps installed on the iOS simulator.',
    inputSchema: z.object({}),
  },
  launchApp: {
    description: 'Launch an installed app by bundle ID.',
    inputSchema: z.object({ bundleId: z.string(), mode: launchMode }),
  },
  terminateApp: {
    description: 'Stop a running app by bundle ID.',
    inputSchema: z.object({ bundleId: z.string() }),
  },
  softReset: {
    description:
      "Reset an installed app to a fresh state and relaunch it. strategy data (default) wipes the app's data; full also reinstalls it and clears its keychain items and privacy permissions.",
    inputSchema: z.object({ bundleId: z.string(), strategy: z.enum(['data', 'full']).optional() }),
  },
  setPermission: {
    description:
      "Grant or deny an app's privacy permission so it does not prompt. limited applies only to photos and critical only to notifications; unset makes the app ask again. Setting notifications restarts SpringBoard, which stops every running app.",
    inputSchema: z.object({
      bundleId: z.string(),
      service: privacyService,
      status: z.enum(['granted', 'denied', 'limited', 'critical', 'unset']),
    }),
  },
  appLogTail: {
    description: "Read the last lines of an app's combined stdout and stderr.",
    inputSchema: z.object({ bundleId: z.string(), lines: z.number().int().min(1).max(1000).default(200) }),
  },
  deviceInfo: {
    description:
      'Read the simulator model, its screen size in points, and its current orientation and display size.',
    inputSchema: z.object({}),
  },
  discoverStoreKitConfig: {
    description:
      "Make an app's in-app purchases work without a sandbox account. It captures the app's products from App Store Connect sandbox and registers them as a local StoreKit configuration. Start it, then open the app's paywall so the app fetches its products while this waits. The app needs in-app purchases registered in App Store Connect.",
    inputSchema: z.object({
      bundleId: z.string(),
      timeoutSeconds: z
        .number()
        .int()
        .min(1)
        .max(300)
        .optional()
        .describe('Seconds to wait for the app to fetch its products. Defaults to 120.'),
    }),
  },
  clearStoreKitConfig: {
    description:
      "Remove an app's local StoreKit configuration so its purchases go to the real sandbox again.",
    inputSchema: z.object({ bundleId: z.string() }),
  },
  simctl: {
    description:
      'Run xcrun simctl with these arguments and return its exit code and output. Name the simulator booted, for example ["ui", "booted", "appearance", "dark"], ["location", "booted", "set", "37.33,-122.03"], or ["status_bar", "booted", "override", "--time", "9:41"]. Limrun allows a subset of simctl, such as ui, location, status_bar, push, privacy, addmedia, uninstall, pbcopy, and pbpaste, and refuses the rest.',
    inputSchema: z.object({ args: z.array(z.string()).min(1), timeoutSeconds }),
  },
  ...recordingDefinitions,
} satisfies Record<keyof IosTools, ToolDefinition>;

/**
 * Returns Vercel AI SDK tools that drive one iOS simulator.
 *
 * @param client An iOS instance client from `Ios.createInstanceClient`. The caller connects and disconnects it.
 */
export function iosTools(client: Ios.InstanceClient): IosTools {
  return createIosTools(client, appSource);
}

export function createIosTools(client: Ios.InstanceClient, resolveApp: ResolveApp): IosTools {
  const d = iosToolDefinitions;
  return {
    screenshot: tool({
      ...d.screenshot,
      execute: async () => {
        const [{ base64, width, height }, elementTree] = await Promise.all([
          client.screenshot(),
          client.elementTreeRaw(),
        ]);
        return { screenshot: { base64, mediaType: 'image/jpeg' }, width, height, elementTree };
      },
    }),

    performActions: tool({
      ...d.performActions,
      execute: ({ actions }) => performActions(client, actions),
    }),

    openUrl: tool({
      ...d.openUrl,
      execute: async ({ url }) => {
        await client.openUrl(url);
        return { opened: url };
      },
    }),

    installApp: tool({
      ...d.installApp,
      execute: async ({ app, launchMode }) => {
        const { source, md5 } = await resolveApp(app);
        const { bundleId } = await client.installApp(source, {
          ...(md5 && { md5 }),
          ...(launchMode && { launchMode }),
        });
        return { installed: bundleId };
      },
    }),

    listApps: tool({
      ...d.listApps,
      execute: async () => appSummaries(await client.listApps()),
    }),

    launchApp: tool({
      ...d.launchApp,
      execute: async ({ bundleId, mode }) => {
        await client.launchApp(bundleId, mode);
        return { launched: bundleId };
      },
    }),

    terminateApp: tool({
      ...d.terminateApp,
      execute: async ({ bundleId }) => {
        await client.terminateApp(bundleId);
        return { terminated: bundleId };
      },
    }),

    softReset: tool({
      ...d.softReset,
      execute: ({ bundleId, strategy }) => client.softReset(bundleId, strategy && { strategy }),
    }),

    setPermission: tool({
      ...d.setPermission,
      execute: async ({ bundleId, service, status }) => {
        await client.setPermission(bundleId, service, status);
        return { set: `${service} ${status} for ${bundleId}` };
      },
    }),

    appLogTail: tool({
      ...d.appLogTail,
      execute: async ({ bundleId, lines }) => ({ logs: tail(await client.appLogTail(bundleId, lines)) }),
    }),

    deviceInfo: tool({
      ...d.deviceInfo,
      execute: () => client.getDeviceInfo(),
    }),

    discoverStoreKitConfig: tool({
      ...d.discoverStoreKitConfig,
      execute: ({ bundleId, timeoutSeconds }) =>
        client.discoverStoreKitConfig(bundleId, timeoutSeconds ? { timeoutSeconds } : undefined),
    }),

    clearStoreKitConfig: tool({
      ...d.clearStoreKitConfig,
      execute: async ({ bundleId }) => {
        await client.clearStoreKitConfig(bundleId);
        return { cleared: bundleId };
      },
    }),

    simctl: tool({
      ...d.simctl,
      execute: async ({ args, timeoutSeconds }, { abortSignal }) => {
        // simctl has commands that stream until stopped, such as log stream.
        // A timeout or a cancelled generation stops the command on the simulator too.
        const timeout = AbortSignal.timeout(timeoutSeconds * 1000);
        const signal = abortSignal ? AbortSignal.any([abortSignal, timeout]) : timeout;
        signal.throwIfAborted();
        const execution = client.simctl(args);
        const finished = execution.wait();
        // After a stop, nobody awaits the command; its rejection must not go unhandled.
        finished.catch(() => {});
        let onAbort!: () => void;
        const stopped = new Promise<never>((_, reject) => {
          onAbort = () => {
            execution.stop();
            reject(
              timeout.aborted ?
                new Error(`simctl was stopped after ${timeoutSeconds} seconds.`)
              : signal.reason,
            );
          };
          signal.addEventListener('abort', onAbort, { once: true });
        });
        try {
          const { code, stdout, stderr } = await Promise.race([finished, stopped]);
          return { exitCode: code, stdout: tail(stdout), stderr: tail(stderr) };
        } finally {
          signal.removeEventListener('abort', onAbort);
        }
      },
    }),

    ...recordingTools(
      (options) => client.startRecording(options),
      () => client.stopRecording({}),
    ),
  };
}
