import type {
  AndroidSelector,
  FindElementResult,
  InstanceClient,
  Ios,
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

// Each factory binds its tools to one device client that the caller created and
// owns. The model never sees an instance ID or an API key, so it can drive only
// that device. Tool names and inputs follow the @limrun/api client methods.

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
