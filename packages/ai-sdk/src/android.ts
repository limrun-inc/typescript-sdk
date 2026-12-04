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
import {
  appInput,
  appSource,
  appSummaries,
  direction,
  launchMode,
  screenshotOutput,
  recordingDefinitions,
  recordingTools,
  tail,
  timeoutSeconds,
  type AppSummary,
  type CommandOutput,
  type NoInput,
  type ResolveApp,
  type Screenshot,
  type ToolDefinition,
} from './shared.js';

type ElementTarget = { selector?: AndroidSelector; x?: number; y?: number };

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
  installApp: Tool<{ app: string }, { installed: string }>;
  listApps: Tool<NoInput, { apps: AppSummary[] }>;
  launchApp: Tool<{ packageName: string; mode?: LaunchAppMode }, LaunchAppResult>;
  terminateApp: Tool<{ packageName: string }, { terminated: string }>;
  logcat: Tool<{ lines: number; packageName?: string }, { logs: string }>;
  adbShell: Tool<{ command: string; timeoutSeconds: number }, CommandOutput>;
  startRecording: Tool<{ quality?: 5 | 6 | 7 | 8 | 9 | 10 }, { recording: true }>;
  stopRecording: Tool<NoInput, { saved: true }>;
};

const selector = z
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
  selector: selector.optional(),
  x: z.number().optional(),
  y: z.number().optional(),
};

async function screenshot(client: InstanceClient): Promise<Screenshot> {
  const { dataUri } = await client.screenshot();
  const match = /^data:([^;]+);base64,(.*)$/s.exec(dataUri);
  if (!match) throw new Error('The emulator returned a screenshot that is not a base64 data URI.');
  return { mediaType: match[1]!, base64: match[2]! };
}

/** What the model reads and sends for each Android tool. `limrunTools` adds an instanceId to each. */
export const androidToolDefinitions = {
  screenshot: {
    description:
      'Take a screenshot of the Android emulator and read its UI hierarchy as UIAutomator XML. Call it before acting so actions target what is on screen, and after acting to check the result.',
    inputSchema: z.object({}),
    toModelOutput: screenshotOutput,
  },
  tap: {
    description: 'Tap an element by selector, or a point by x and y. Give one of the two.',
    inputSchema: z.object(target),
  },
  setText: {
    description:
      'Type text into the element matched by selector or at x and y. Without a target, types into the focused field.',
    inputSchema: z.object({ text: z.string(), ...target }),
  },
  pressKey: {
    description: 'Press a key, such as BACK, HOME, ENTER, or TAB, optionally with modifiers such as shift.',
    inputSchema: z.object({ key: z.string(), modifiers: z.array(z.string()).optional() }),
  },
  scrollScreen: {
    description: 'Scroll the whole screen.',
    inputSchema: z.object({ direction, amount: z.number().optional() }),
  },
  scrollElement: {
    description: 'Scroll inside the container matched by selector or at x and y.',
    inputSchema: z.object({ direction, amount: z.number().optional(), ...target }),
  },
  findElement: {
    description: 'Find the elements that match a selector. Use it to check a selector before acting on it.',
    inputSchema: z.object({ selector, limit: z.number().int().min(1).optional() }),
  },
  openUrl: {
    description: 'Open a URL or deeplink.',
    inputSchema: z.object({ url: z.string() }),
  },
  installApp: {
    description: 'Install an APK on the Android emulator. Returns its package name.',
    inputSchema: z.object({ app: appInput }),
  },
  listApps: {
    description: 'List the launchable apps on the Android emulator. bundleId is the package name.',
    inputSchema: z.object({}),
  },
  launchApp: {
    description: 'Launch an installed app by package name.',
    inputSchema: z.object({ packageName: z.string(), mode: launchMode }),
  },
  terminateApp: {
    description: 'Force-stop an app by package name.',
    inputSchema: z.object({ packageName: z.string() }),
  },
  logcat: {
    description:
      "Read the last lines of the device log. packageName keeps only a running app's lines; omit it to read a crash, since a crashed app has no process left.",
    inputSchema: z.object({
      lines: z.number().int().min(1).max(5000).default(200),
      packageName: z.string().optional(),
    }),
  },
  adbShell: {
    description:
      'Run a command line in the emulator\'s adb shell and return its exit code and output. For example "pm grant com.example android.permission.CAMERA", "pm clear com.example", "cmd uimode night yes", or "settings put system font_scale 1.3".',
    inputSchema: z.object({ command: z.string().min(1), timeoutSeconds }),
  },
  ...recordingDefinitions,
} satisfies Record<keyof AndroidTools, ToolDefinition>;

/**
 * Returns Vercel AI SDK tools that drive one Android emulator.
 *
 * @param client An Android instance client from `createInstanceClient`. The caller connects and disconnects it.
 */
export function androidTools(client: InstanceClient): AndroidTools {
  return createAndroidTools(client, appSource);
}

export function createAndroidTools(client: InstanceClient, resolveApp: ResolveApp): AndroidTools {
  const d = androidToolDefinitions;
  return {
    screenshot: tool({
      ...d.screenshot,
      execute: async () => {
        const [image, { xml }] = await Promise.all([screenshot(client), client.getElementTree()]);
        return { screenshot: image, elementTree: xml };
      },
    }),

    tap: tool({
      ...d.tap,
      execute: (input) => client.tap(input),
    }),

    setText: tool({
      ...d.setText,
      execute: ({ text, ...input }) =>
        client.setText(input.selector || input.x !== undefined ? input : undefined, text),
    }),

    pressKey: tool({
      ...d.pressKey,
      execute: ({ key, modifiers }) => client.pressKey(key, modifiers),
    }),

    scrollScreen: tool({
      ...d.scrollScreen,
      execute: ({ direction, amount }) => client.scrollScreen(direction, amount),
    }),

    scrollElement: tool({
      ...d.scrollElement,
      execute: ({ direction, amount, ...input }) => client.scrollElement(input, direction, amount),
    }),

    findElement: tool({
      ...d.findElement,
      execute: ({ selector, limit }) => client.findElement(selector, limit),
    }),

    openUrl: tool({
      ...d.openUrl,
      execute: ({ url }) => client.openUrl(url),
    }),

    installApp: tool({
      ...d.installApp,
      execute: async ({ app }) => {
        const { source, md5 } = await resolveApp(app);
        const { packageName } = await client.installApp(source, { ...(md5 && { md5 }) });
        return { installed: packageName };
      },
    }),

    listApps: tool({
      ...d.listApps,
      execute: async () => appSummaries(await client.listApps()),
    }),

    launchApp: tool({
      ...d.launchApp,
      execute: ({ packageName, mode }) => client.launchApp(packageName, { mode }),
    }),

    terminateApp: tool({
      ...d.terminateApp,
      execute: async ({ packageName }) => {
        await client.terminateApp(packageName);
        return { terminated: packageName };
      },
    }),

    logcat: tool({
      ...d.logcat,
      execute: async ({ lines, packageName }) => {
        const args = ['-d', '-t', String(lines)];
        if (packageName) {
          const { stdout } = await client.adbShell('pidof', [packageName]);
          const pid = stdout.trim().split(/\s+/)[0];
          if (!pid) throw new Error(`${packageName} is not running. Launch it, or omit packageName.`);
          args.push(`--pid=${pid}`);
        }
        const { stdout, stderr, exitCode } = await client.adbShell('logcat', args);
        if (exitCode !== 0) throw new Error(`logcat exited with code ${exitCode}: ${stderr}`);
        return { logs: tail(stdout) };
      },
    }),

    adbShell: tool({
      ...d.adbShell,
      execute: async ({ command, timeoutSeconds }) => {
        const { exitCode, stdout, stderr } = await client.adbShell('sh', ['-c', command], {
          timeoutMs: timeoutSeconds * 1000,
        });
        return { exitCode, stdout: tail(stdout), stderr: tail(stderr) };
      },
    }),

    ...recordingTools(
      (options) => client.startRecording(options),
      () => client.stopRecording({}),
    ),
  };
}
