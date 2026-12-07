import type {
  Ios,
  LaunchAppMode,
  MacosAxStandardAction,
  MacosAxWindowState,
  MacosClient,
  MacosLaunchAppResult,
  MacosModifier,
} from '@limrun/api';
import { tool, type Tool } from 'ai';
import { z } from 'zod';
import {
  appInput,
  appSource,
  appSummaries,
  launchMode,
  screenshotOutput,
  sleep,
  recordingDefinitions,
  recordingTools,
  selector,
  tail,
  waitMs,
  type AppSummary,
  type CommandOutput,
  type NoInput,
  type ResolveApp,
  type Screenshot,
  type ToolDefinition,
} from './shared.js';

type Point = { x: number; y: number };

/** One action of the macOS performActions tool. Coordinates are pixels of the screenshot. */
export type MacosAction =
  | { type: 'click'; x: number; y: number; button?: 'left' | 'right' }
  | { type: 'tapElement'; selector: Ios.AccessibilitySelector }
  | { type: 'incrementElement'; selector: Ios.AccessibilitySelector }
  | { type: 'decrementElement'; selector: Ios.AccessibilitySelector }
  | { type: 'setElementValue'; text: string; selector?: Ios.AccessibilitySelector }
  | { type: 'elementAction'; selector: Ios.AccessibilitySelector; action: MacosAxStandardAction }
  | { type: 'customElementAction'; selector: Ios.AccessibilitySelector; name: string }
  | { type: 'focusElement'; selector: Ios.AccessibilitySelector }
  | { type: 'selectElement'; selector: Ios.AccessibilitySelector; selected?: boolean }
  | { type: 'expandElement'; selector: Ios.AccessibilitySelector }
  | { type: 'collapseElement'; selector: Ios.AccessibilitySelector }
  | { type: 'selectText'; location: number; length: number; selector?: Ios.AccessibilitySelector }
  | { type: 'replaceSelectedText'; text: string; selector?: Ios.AccessibilitySelector }
  | {
      type: 'setWindowFrame';
      selector: Ios.AccessibilitySelector;
      x: number;
      y: number;
      width: number;
      height: number;
    }
  | { type: 'setWindowState'; selector: Ios.AccessibilitySelector; state: MacosAxWindowState }
  | { type: 'selectMenuItem'; path: string[]; bundleId?: string }
  | { type: 'waitForElement'; selector: Ios.AccessibilitySelector; gone?: boolean; timeoutMs?: number }
  | { type: 'typeText'; text: string }
  | { type: 'pressKey'; key: string; modifiers?: MacosModifier[] }
  | { type: 'scroll'; dx?: number; dy?: number; at?: Point }
  | { type: 'drag'; fromX: number; fromY: number; toX: number; toY: number; durationMs?: number }
  | { type: 'wait'; durationMs: number };

/** Tools from {@link macosTools}. */
export type MacosTools = {
  screenshot: Tool<NoInput, { screenshot: Screenshot; elementTree: string }>;
  performActions: Tool<{ actions: MacosAction[] }, { completed: number }>;
  openUrl: Tool<{ url: string }, { opened: string }>;
  run: Tool<{ command: string; cwd?: string; timeoutSeconds: number }, CommandOutput>;
  installApp: Tool<{ app: string; launchMode?: LaunchAppMode }, { installed: string }>;
  listApps: Tool<NoInput, { apps: AppSummary[] }>;
  launchApp: Tool<{ app: string; mode?: LaunchAppMode }, MacosLaunchAppResult>;
  terminateApp: Tool<{ bundleId: string }, { terminated: string }>;
  appLogTail: Tool<{ bundleId: string; lines: number }, { logs: string }>;
  startRecording: Tool<{ quality?: 5 | 6 | 7 | 8 | 9 | 10 }, { recording: true }>;
  stopRecording: Tool<NoInput, { saved: true }>;
};

const x = z.number().describe('Pixels from the left edge of the screenshot.');
const y = z.number().describe('Pixels from the top edge of the screenshot.');

const standardActions = [
  'press',
  'increment',
  'decrement',
  'confirm',
  'cancel',
  'raise',
  'showMenu',
  'pick',
  'scrollToVisible',
  'showAlternateUI',
  'showDefaultUI',
] as const satisfies readonly MacosAxStandardAction[];

const textSelector = selector.optional().describe('Omit to use the focused element.');

const action: z.ZodType<MacosAction> = z.discriminatedUnion('type', [
  z.object({ type: z.literal('click'), x, y, button: z.enum(['left', 'right']).optional() }),
  z.object({ type: z.literal('tapElement'), selector }),
  z.object({ type: z.literal('incrementElement'), selector }),
  z.object({ type: z.literal('decrementElement'), selector }),
  z.object({
    type: z.literal('setElementValue'),
    text: z.string().describe('Set as the value at once, without key presses.'),
    selector: selector.optional().describe('Omit to set the value of the focused element.'),
  }),
  z.object({
    type: z.literal('elementAction'),
    selector,
    action: z
      .enum(standardActions)
      .describe(
        "An action the element's actions list: press clicks it without the mouse, confirm and cancel act as Return and Escape, raise brings a window forward, showMenu opens its context menu, pick chooses a menu option, scrollToVisible scrolls it on screen.",
      ),
  }),
  z.object({
    type: z.literal('customElementAction'),
    selector,
    name: z.string().describe("An app-defined action from the element's actions, such as Archive."),
  }),
  z.object({ type: z.literal('focusElement'), selector }),
  z.object({
    type: z.literal('selectElement'),
    selector,
    selected: z.boolean().optional().describe('False deselects. Defaults to true.'),
  }),
  z.object({ type: z.literal('expandElement'), selector }),
  z.object({ type: z.literal('collapseElement'), selector }),
  z.object({
    type: z.literal('selectText'),
    location: z.number().int().min(0).describe('Start of the range, in UTF-16 code units.'),
    length: z.number().int().min(0).describe('Length of the range; 0 places the insertion point.'),
    selector: textSelector,
  }),
  z.object({
    type: z.literal('replaceSelectedText'),
    text: z.string().describe('Replaces the selected text, without key presses.'),
    selector: textSelector,
  }),
  z.object({
    type: z.literal('setWindowFrame'),
    selector,
    x,
    y,
    width: z.number().positive().describe('Width in screenshot pixels.'),
    height: z.number().positive().describe('Height in screenshot pixels.'),
  }),
  z.object({
    type: z.literal('setWindowState'),
    selector,
    state: z.enum(['minimized', 'fullScreen', 'normal']),
  }),
  z.object({
    type: z.literal('selectMenuItem'),
    path: z
      .array(z.string())
      .min(1)
      .describe('Menu bar titles from the top down, such as ["File", "Export as PDF…"].'),
    bundleId: z.string().optional().describe("A running app's menu bar. Defaults to the frontmost app."),
  }),
  z.object({
    type: z.literal('waitForElement'),
    selector,
    gone: z.boolean().optional().describe('Wait until no element matches instead.'),
    timeoutMs: z.number().int().min(0).max(60_000).optional().describe('Defaults to 10000.'),
  }),
  z.object({
    type: z.literal('typeText'),
    text: z.string().describe('Typed with key presses on the US layout.'),
  }),
  z.object({
    type: z.literal('pressKey'),
    key: z.string().describe('A key such as enter, tab, escape, backspace, up, f5, or a.'),
    modifiers: z.array(z.enum(['shift', 'control', 'option', 'command'])).optional(),
  }),
  z.object({
    type: z.literal('scroll'),
    dx: z.number().optional().describe('Pixels to scroll right; negative scrolls left.'),
    dy: z.number().optional().describe('Pixels to scroll down; negative scrolls up.'),
    at: z.object({ x, y }).optional().describe('Where to scroll. Defaults to the pointer.'),
  }),
  z.object({ type: z.literal('drag'), fromX: x, fromY: y, toX: x, toY: y, durationMs: waitMs.optional() }),
  z.object({ type: z.literal('wait'), durationMs: waitMs }),
]);

function perform(
  action: MacosAction,
  client: MacosClient,
  abortSignal: AbortSignal | undefined,
): Promise<unknown> {
  switch (action.type) {
    case 'click':
      return client.tap({ x: action.x, y: action.y }, action.button && { button: action.button });
    case 'tapElement':
      return client.tapElement(action.selector);
    case 'incrementElement':
      return client.incrementElement(action.selector);
    case 'decrementElement':
      return client.decrementElement(action.selector);
    case 'setElementValue':
      return client.setElementValue(action.text, action.selector);
    case 'elementAction':
      return client.axAction(action.selector, action.action);
    case 'customElementAction':
      return client.axCustom(action.selector, action.name);
    case 'focusElement':
      return client.axFocus(action.selector);
    case 'selectElement':
      return client.axSelect(action.selector, action.selected);
    case 'expandElement':
      return client.axExpand(action.selector);
    case 'collapseElement':
      return client.axCollapse(action.selector);
    case 'selectText':
      return client.axSelectText({ location: action.location, length: action.length }, action.selector);
    case 'replaceSelectedText':
      return client.axReplaceText(action.text, action.selector);
    case 'setWindowFrame':
      return client.axSetFrame(action.selector, {
        x: action.x,
        y: action.y,
        width: action.width,
        height: action.height,
      });
    case 'setWindowState':
      return client.axSetWindowState(action.selector, action.state);
    case 'selectMenuItem':
      return client.axSelectMenuItem(
        action.path,
        action.bundleId ? { bundleId: action.bundleId } : undefined,
      );
    case 'waitForElement':
      return client.axWaitForElement(action.selector, {
        ...(action.gone && { gone: true }),
        ...(action.timeoutMs !== undefined && { timeoutMs: action.timeoutMs }),
      });
    case 'typeText':
      return client.typeText(action.text);
    case 'pressKey':
      return client.pressKey(action.key, action.modifiers);
    case 'scroll':
      return client.scroll({
        ...(action.dx !== undefined && { dx: action.dx }),
        ...(action.dy !== undefined && { dy: action.dy }),
        ...(action.at && { at: action.at }),
      });
    case 'drag':
      return client.drag(
        { x: action.fromX, y: action.fromY },
        { x: action.toX, y: action.toY },
        action.durationMs !== undefined ? { durationMs: action.durationMs } : undefined,
      );
    case 'wait':
      return sleep(action.durationMs, abortSignal);
    default:
      // A new MacosAction type fails the build here instead of doing nothing.
      return action satisfies never;
  }
}

async function runCommand(
  client: MacosClient,
  command: string,
  options: { cwd?: string; timeoutSeconds?: number },
  abortSignal: AbortSignal | undefined,
) {
  abortSignal?.throwIfAborted();
  const child = client.run(command, options);
  // A cancelled generation ends the command and everything it started in the guest.
  const onAbort = () => void child.kill();
  abortSignal?.addEventListener('abort', onAbort, { once: true });
  // Each data event is one line without its line break.
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (line: string) => (stdout += line + '\n'));
  child.stderr.on('data', (line: string) => (stderr += line + '\n'));
  try {
    const { exitCode } = await child;
    abortSignal?.throwIfAborted();
    return { exitCode, stdout: tail(stdout), stderr: tail(stderr) };
  } finally {
    abortSignal?.removeEventListener('abort', onAbort);
  }
}

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'"'"'`)}'`;
}

/** What the model reads and sends for each macOS tool. `limrunTools` adds an instanceId to each. */
export const macosToolDefinitions = {
  screenshot: {
    description:
      "Take a screenshot of the Mac and read the frontmost app's accessibility element tree, which starts at any system prompt in front of it. Call it before acting so actions target what is on screen, and after acting to check the result. The screenshot's pixels are the coordinates performActions takes, and each element's frame is in them. The tree may not list every visible element.",
    inputSchema: z.object({}),
    toModelOutput: screenshotOutput,
  },
  performActions: {
    description:
      'Run a list of mouse, keyboard, element and menu actions on the Mac in order. The list stops at the first action that fails. Prefer tapElement or elementAction with a selector from the element tree over click with coordinates; a selector must match exactly one element. Use selectMenuItem for menu bar commands, and pressKey with modifiers for shortcuts, such as space with command for Spotlight. Use waitForElement, or a wait, before the next screenshot when the screen needs time to change.',
    inputSchema: z.object({ actions: z.array(action).min(1) }),
  },
  openUrl: {
    description: 'Open a web URL in the default browser, or a deeplink in the app that claims its scheme.',
    inputSchema: z.object({ url: z.string() }),
  },
  run: {
    description:
      "Run a shell command line on the Mac as the guest's user, with a login shell's PATH, and return its exit code and output. GUI tools such as open and osascript work. Start long-running servers in the background, for example with nohup ... &, so the call returns.",
    inputSchema: z.object({
      command: z.string().min(1),
      cwd: z
        .string()
        .optional()
        .describe("Working directory relative to the user's home. Defaults to the home."),
      timeoutSeconds: z.number().int().min(1).max(3600).default(300),
    }),
  },
  installApp: {
    description: 'Install a macOS app from a zip or tar.gz of its .app folder. Returns its bundle ID.',
    inputSchema: z.object({
      app: appInput,
      launchMode: launchMode.describe(
        'Open the app after installing it: ForegroundIfRunning, or RelaunchIfRunning to restart it. Omit to only install.',
      ),
    }),
  },
  listApps: {
    description: 'List the apps the guest user can open, with the pid of each running one.',
    inputSchema: z.object({}),
  },
  launchApp: {
    description: 'Launch an app and bring it to the front.',
    inputSchema: z.object({
      app: z
        .string()
        .describe('Bundle ID (com.apple.TextEdit), name (TextEdit), or path (/Applications/Safari.app).'),
      mode: launchMode,
    }),
  },
  terminateApp: {
    description: 'Stop every process of an app by bundle ID.',
    inputSchema: z.object({ bundleId: z.string() }),
  },
  appLogTail: {
    description:
      "Read the last lines of an app's log: its stdout and stderr when launchApp started it, and its unified log messages from the past hour.",
    inputSchema: z.object({ bundleId: z.string(), lines: z.number().int().min(1).max(1000).default(200) }),
  },
  ...recordingDefinitions,
} satisfies Record<keyof MacosTools, ToolDefinition>;

/**
 * Returns Vercel AI SDK tools that drive one macOS virtual machine.
 *
 * @param client A macOS client from `lim.macosInstances.createClient`. The caller creates and disconnects it.
 */
export function macosTools(client: MacosClient): MacosTools {
  return createMacosTools(client, appSource);
}

export function createMacosTools(client: MacosClient, resolveApp: ResolveApp): MacosTools {
  const d = macosToolDefinitions;
  return {
    screenshot: tool({
      ...d.screenshot,
      execute: async () => {
        const [jpeg, elementTree] = await Promise.all([client.screenshot(), client.elementTreeRaw()]);
        return { screenshot: { base64: jpeg.toString('base64'), mediaType: 'image/jpeg' }, elementTree };
      },
    }),

    performActions: tool({
      ...d.performActions,
      execute: async ({ actions }, { abortSignal }) => {
        for (const [index, action] of actions.entries()) {
          try {
            await perform(action, client, abortSignal);
          } catch (error) {
            const ran = index ? `; actions 1 to ${index} ran` : '';
            throw new Error(
              `Action ${index + 1} of ${actions.length} (${action.type}) failed${ran}: ${
                (error as Error).message
              }`,
              { cause: error },
            );
          }
        }
        return { completed: actions.length };
      },
    }),

    openUrl: tool({
      ...d.openUrl,
      // The guest has no open-URL call; `open -u` hands the URL to the app that claims its scheme.
      execute: async ({ url }, { abortSignal }) => {
        const { exitCode, stderr } = await runCommand(client, `open -u ${shellQuote(url)}`, {}, abortSignal);
        if (exitCode !== 0) throw new Error(`open exited with code ${exitCode}: ${stderr}`);
        return { opened: url };
      },
    }),

    run: tool({
      ...d.run,
      execute: ({ command, cwd, timeoutSeconds }, { abortSignal }) =>
        runCommand(client, command, { ...(cwd && { cwd }), timeoutSeconds }, abortSignal),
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
      execute: ({ app, mode }) => client.launchApp(app, mode && { mode }),
    }),

    terminateApp: tool({
      ...d.terminateApp,
      execute: async ({ bundleId }) => {
        await client.terminateApp(bundleId);
        return { terminated: bundleId };
      },
    }),

    appLogTail: tool({
      ...d.appLogTail,
      execute: async ({ bundleId, lines }) => ({ logs: tail(await client.appLogTail(bundleId, lines)) }),
    }),

    ...recordingTools(
      (options) => client.startRecording(options),
      () => client.stopRecording(),
    ),
  };
}
