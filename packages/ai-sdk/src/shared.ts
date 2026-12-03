import { z } from 'zod';

export type Screenshot = { base64: string; mediaType: string };
export type NoInput = Record<never, never>;
export type AppSummary = { bundleId: string; name: string; installType: string };
export type CommandOutput = { exitCode: number; stdout: string; stderr: string };

/**
 * Turns the `app` input of an installApp tool into what the device client installs from.
 * limrunTools passes one that signs uploaded-app names with the API key, because a
 * device's own token may not be allowed to read the organization's uploads.
 */
export type AppSource = string | { assetName: string };
export type ResolveApp = (app: string) => Promise<AppSource>;

export const appSource: ResolveApp = async (app) => (app.startsWith('https://') ? app : { assetName: app });

/** Sends the screenshot to the model as an image and the rest of the output as JSON text. */
export function screenshotToModel({ screenshot, ...rest }: { screenshot: Screenshot }) {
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
  return { apps: apps.map(({ bundleId, name, installType }) => ({ bundleId, name, installType })) };
}

// Command output keeps its end, where errors and results are.
const MAX_OUTPUT_CHARS = 30_000;

export function tail(text: string): string {
  return text.length > MAX_OUTPUT_CHARS ?
      `[first ${text.length - MAX_OUTPUT_CHARS} characters cut]\n${text.slice(-MAX_OUTPUT_CHARS)}`
    : text;
}

export const launchMode = z
  .enum(['ForegroundIfRunning', 'RelaunchIfRunning'])
  .optional()
  .describe('ForegroundIfRunning (default) brings a running app forward; RelaunchIfRunning restarts it.');

export const direction = z.enum(['up', 'down', 'left', 'right']);

export const appInput = z
  .string()
  .describe('An https URL of the app archive, or the name of an app uploaded to Limrun.');

export const timeoutSeconds = z
  .number()
  .int()
  .min(1)
  .max(600)
  .default(60)
  .describe('Seconds before the command is stopped. Defaults to 60.');

export const recordingQuality = z
  .union([z.literal(5), z.literal(6), z.literal(7), z.literal(8), z.literal(9), z.literal(10)])
  .optional()
  .describe('Encoder quality from 5 (default) to 10. Higher values make larger files.');

export const startRecordingDescription =
  'Start recording the screen as video. stopRecording saves it to Limrun, where it can be downloaded later; a recording still running is saved when the device stops.';
export const stopRecordingDescription = 'Stop the screen recording and save it to Limrun.';
