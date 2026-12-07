import { tool } from 'ai';
import { z } from 'zod';

export type Screenshot = { base64: string; mediaType: string };
export type NoInput = Record<never, never>;
export type AppSummary = { bundleId: string; name: string; installType: string; pid?: number };
export type CommandOutput = { exitCode: number; stdout: string; stderr: string };

/** What a device client installs from: a URL, or the name of an app uploaded to Limrun. */
type AppSource = string | { assetName: string };

/**
 * Reads the `app` input of the install and create tools. An https URL is a download; anything
 * else is the name of an uploaded app. Other URLs are refused, since no uploaded app has one as its name.
 */
export function parseApp(app: string): AppSource {
  if (app.startsWith('https://')) return app;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(app)) {
    throw new Error(`${app} is not an https URL. Give an https URL or the name of an uploaded app.`);
  }
  return { assetName: app };
}

/**
 * Turns the `app` input into what the device client installs from. `limrunTools` passes one that
 * signs uploaded-app names with the API key, because a device's own token may not be allowed to
 * read the organization's uploads.
 */
export type ResolveApp = (app: string) => Promise<{ source: AppSource; md5?: string }>;

export const appSource: ResolveApp = async (app) => ({ source: parseApp(app) });

/** A tool's model-facing half: what the model reads and sends. Each platform keeps one per tool. */
export type ToolDefinition = {
  description: string;
  inputSchema: z.ZodObject;
  toModelOutput?: typeof screenshotOutput;
};

/** Sends the screenshot to the model as an image and the rest of the output as JSON text. */
export function screenshotOutput({
  output: { screenshot, ...rest },
}: {
  output: { screenshot: Screenshot };
}) {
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
export function appSummaries(apps: AppSummary[]): { apps: AppSummary[] } {
  return {
    apps: apps.map(({ bundleId, name, installType, pid }) => ({
      bundleId,
      name,
      installType,
      ...(pid !== undefined && { pid }),
    })),
  };
}

// Command output keeps its end, where errors and results are.
const MAX_OUTPUT_CHARS = 30_000;

export function tail(text: string): string {
  return text.length > MAX_OUTPUT_CHARS ?
      `[first ${text.length - MAX_OUTPUT_CHARS} characters cut]\n${text.slice(-MAX_OUTPUT_CHARS)}`
    : text;
}

/** Waits, and stops waiting with the generation's error when it is cancelled. */
export function sleep(ms: number, abortSignal: AbortSignal | undefined): Promise<void> {
  return new Promise((resolve, reject) => {
    abortSignal?.throwIfAborted();
    const onAbort = () => {
      clearTimeout(timer);
      reject(abortSignal!.reason);
    };
    const timer = setTimeout(() => {
      abortSignal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    abortSignal?.addEventListener('abort', onAbort, { once: true });
  });
}

export const launchMode = z
  .enum(['ForegroundIfRunning', 'RelaunchIfRunning'])
  .optional()
  .describe('ForegroundIfRunning (default) brings a running app forward; RelaunchIfRunning restarts it.');

/** The accessibility selector iOS and macOS element actions take. */
export const selector = z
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

export const direction = z.enum(['up', 'down', 'left', 'right']);

export const appInput = z
  .string()
  .describe('An https URL of the app archive, or the name of an app uploaded to Limrun.');

// A setTimeout longer than about 24.8 days fires at once, so waits are capped well below that.
export const waitMs = z.number().int().min(0).max(60_000);

export const timeoutSeconds = z
  .number()
  .int()
  .min(1)
  .max(600)
  .default(60)
  .describe('Seconds before the command is stopped. Defaults to 60.');

const recordingQuality = z
  .union([z.literal(5), z.literal(6), z.literal(7), z.literal(8), z.literal(9), z.literal(10)])
  .optional()
  .describe('Encoder quality from 5 (default) to 10. Higher values make larger files.');

const startRecording = {
  description:
    'Start recording the screen as video. stopRecording saves it to Limrun, where it can be downloaded later; a recording still running is saved when the device stops.',
  inputSchema: z.object({ quality: recordingQuality }),
} satisfies ToolDefinition;

const stopRecording = {
  description: 'Stop the screen recording and save it to Limrun.',
  inputSchema: z.object({}),
} satisfies ToolDefinition;

/** The recording tools' model-facing halves, for each platform's definitions table. */
export const recordingDefinitions = { startRecording, stopRecording };

type RecordingOptions = { quality?: 5 | 6 | 7 | 8 | 9 | 10; persist: boolean };

/**
 * The recording tools, which every platform runs the same way. The clients differ only in how
 * a recording stops: iOS and Android take where to save it, and macOS saves where it started.
 */
export function recordingTools(
  start: (options: RecordingOptions) => Promise<unknown>,
  stop: () => Promise<unknown>,
) {
  return {
    startRecording: tool({
      ...startRecording,
      execute: async ({ quality }) => {
        await start({ ...(quality && { quality }), persist: true });
        return { recording: true as const };
      },
    }),
    stopRecording: tool({
      ...stopRecording,
      execute: async () => {
        await stop();
        return { saved: true as const };
      },
    }),
  };
}
