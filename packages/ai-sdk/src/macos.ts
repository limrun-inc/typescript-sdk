import type { LaunchAppMode, MacosClient, MacosLaunchAppResult, MacosModifier } from '@limrun/api';
import { tool, type Tool } from 'ai';
import { z } from 'zod';
import {
  appInput,
  appSource,
  appSummaries,
  launchMode,
  recordingQuality,
  screenshotToModel,
  startRecordingDescription,
  stopRecordingDescription,
  tail,
  type AppSummary,
  type CommandOutput,
  type NoInput,
  type ResolveApp,
  type Screenshot,
} from './shared.js';

/** One action of the macOS performActions tool. Coordinates are pixels of the screenshot. */
export type MacosAction =
  | { type: 'click'; x: number; y: number; button?: 'left' | 'right' }
  | { type: 'typeText'; text: string }
  | { type: 'pressKey'; key: string; modifiers?: MacosModifier[] }
  | { type: 'scroll'; dx?: number; dy?: number; x?: number; y?: number }
  | { type: 'drag'; fromX: number; fromY: number; toX: number; toY: number; durationMs?: number }
  | { type: 'wait'; durationMs: number };

/** Tools from {@link macosTools}. */
export type MacosTools = {
  screenshot: Tool<NoInput, { screenshot: Screenshot }>;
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

const action: z.ZodType<MacosAction> = z.discriminatedUnion('type', [
  z.object({ type: z.literal('click'), x, y, button: z.enum(['left', 'right']).optional() }),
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
    x: x.optional().describe('Where to scroll, with y. Defaults to the pointer.'),
    y: y.optional(),
  }),
  z.object({
    type: z.literal('drag'),
    fromX: x,
    fromY: y,
    toX: x,
    toY: y,
    durationMs: z.number().optional(),
  }),
  z.object({ type: z.literal('wait'), durationMs: z.number() }),
]);

async function run(action: MacosAction, client: MacosClient): Promise<void> {
  switch (action.type) {
    case 'click':
      return client.tap({ x: action.x, y: action.y }, action.button && { button: action.button });
    case 'typeText':
      return client.typeText(action.text);
    case 'pressKey':
      return client.pressKey(action.key, action.modifiers);
    case 'scroll':
      if ((action.x === undefined) !== (action.y === undefined)) {
        throw new Error('Give both x and y to scroll at a point, or neither.');
      }
      return client.scroll({
        ...(action.dx !== undefined && { dx: action.dx }),
        ...(action.dy !== undefined && { dy: action.dy }),
        ...(action.x !== undefined && { at: { x: action.x, y: action.y! } }),
      });
    case 'drag':
      return client.drag(
        { x: action.fromX, y: action.fromY },
        { x: action.toX, y: action.toY },
        action.durationMs !== undefined ? { durationMs: action.durationMs } : undefined,
      );
    case 'wait':
      return new Promise((resolve) => setTimeout(resolve, action.durationMs));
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

// The guest has no open-URL call; `open -u` hands the URL to the app that claims its scheme.
function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'"'"'`)}'`;
}

/**
 * Returns Vercel AI SDK tools that drive one macOS virtual machine.
 *
 * @param client A macOS client from `lim.macosInstances.createClient`. The caller creates and disconnects it.
 */
export function macosTools(client: MacosClient): MacosTools {
  return createMacosTools(client, appSource);
}

export function createMacosTools(client: MacosClient, resolveApp: ResolveApp): MacosTools {
  return {
    screenshot: tool({
      description:
        'Take a screenshot of the Mac. macOS has no element tree here, so read positions off a fresh screenshot before clicking. Its pixels are the coordinates performActions takes.',
      inputSchema: z.object({}),
      execute: async () => ({
        screenshot: { base64: (await client.screenshot()).toString('base64'), mediaType: 'image/jpeg' },
      }),
      toModelOutput: ({ output }) => screenshotToModel(output),
    }),

    performActions: tool({
      description:
        'Run a list of mouse and keyboard actions on the Mac in order. The list stops at the first action that fails. Use pressKey with modifiers for shortcuts, such as space with command for Spotlight. Add a wait before the next screenshot when the screen needs time to change.',
      inputSchema: z.object({ actions: z.array(action).min(1) }),
      execute: async ({ actions }) => {
        for (const [index, action] of actions.entries()) {
          try {
            await run(action, client);
          } catch (error) {
            const ran = index ? `; actions 1 to ${index} ran` : '';
            throw new Error(
              `Action ${index + 1} of ${actions.length} (${action.type}) failed${ran}: ${
                (error as Error).message
              }`,
            );
          }
        }
        return { completed: actions.length };
      },
    }),

    openUrl: tool({
      description: 'Open a web URL in the default browser, or a deeplink in the app that claims its scheme.',
      inputSchema: z.object({ url: z.string() }),
      execute: async ({ url }) => {
        const { exitCode, stderr } = await runCommand(client, `open -u ${shellQuote(url)}`, {}, undefined);
        if (exitCode !== 0) throw new Error(`open exited with code ${exitCode}: ${stderr}`);
        return { opened: url };
      },
    }),

    run: tool({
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
      execute: ({ command, cwd, timeoutSeconds }, { abortSignal }) =>
        runCommand(client, command, { ...(cwd && { cwd }), timeoutSeconds }, abortSignal),
    }),

    installApp: tool({
      description: 'Install a macOS app from a zip or tar.gz of its .app folder. Returns its bundle ID.',
      inputSchema: z.object({
        app: appInput,
        launchMode: launchMode.describe(
          'Open the app after installing it: ForegroundIfRunning, or RelaunchIfRunning to restart it. Omit to only install.',
        ),
      }),
      execute: async ({ app, launchMode }) => {
        const { bundleId } = await client.installApp(await resolveApp(app), launchMode && { launchMode });
        return { installed: bundleId };
      },
    }),

    listApps: tool({
      description: 'List the apps the guest user can open.',
      inputSchema: z.object({}),
      execute: async () => appSummaries(await client.listApps()),
    }),

    launchApp: tool({
      description: 'Launch an app and bring it to the front.',
      inputSchema: z.object({
        app: z
          .string()
          .describe('Bundle ID (com.apple.TextEdit), name (TextEdit), or path (/Applications/Safari.app).'),
        mode: launchMode,
      }),
      execute: ({ app, mode }) => client.launchApp(app, mode && { mode }),
    }),

    terminateApp: tool({
      description: 'Stop every process of an app by bundle ID.',
      inputSchema: z.object({ bundleId: z.string() }),
      execute: async ({ bundleId }) => {
        await client.terminateApp(bundleId);
        return { terminated: bundleId };
      },
    }),

    appLogTail: tool({
      description:
        "Read the last lines of an app's log: its stdout and stderr when launchApp started it, and its unified log messages from the past hour.",
      inputSchema: z.object({ bundleId: z.string(), lines: z.number().int().min(1).max(1000).default(200) }),
      execute: async ({ bundleId, lines }) => ({ logs: await client.appLogTail(bundleId, lines) }),
    }),

    startRecording: tool({
      description: startRecordingDescription,
      inputSchema: z.object({ quality: recordingQuality }),
      execute: async ({ quality }) => {
        await client.startRecording({ ...(quality && { quality }), persist: true });
        return { recording: true as const };
      },
    }),

    stopRecording: tool({
      description: stopRecordingDescription,
      inputSchema: z.object({}),
      execute: async () => {
        await client.stopRecording();
        return { saved: true as const };
      },
    }),
  };
}
