import { Flags } from '@oclif/core';
import type { SessionLogLine } from '@limrun/api';
import { BaseCommand } from '../../base-command';
import { desktopIdFlag } from '../../lib/desktop-platform';
import { interruption, stopBeforeQuitting } from '../../lib/interrupted';

export default class ChromeConsoleLog extends BaseCommand {
  static summary = "Print or follow the browser's console on a Chrome instance";
  static description =
    'Print what the pages, frames and workers of a Chrome instance logged to the console, their ' +
    "uncaught errors, and the browser's own messages, such as a blocked request. Without `--follow` " +
    'it prints the last lines the open pages kept and exits; with it, it keeps printing new lines ' +
    'until you stop the command. Pages can notice a console capture, so the command captures only ' +
    'while it runs, unless a capture is already running.';
  static examples = [
    '<%= config.bin %> chrome console-log',
    '<%= config.bin %> chrome console-log --tail 20',
    '<%= config.bin %> chrome console-log --follow --id <instance-ID>',
  ];

  static flags = {
    ...BaseCommand.baseFlags,
    id: desktopIdFlag('chrome'),
    follow: Flags.boolean({
      char: 'f',
      description: 'Keep printing new lines until interrupted.',
      default: false,
    }),
    tail: Flags.integer({
      char: 'n',
      description: 'Number of recent lines to print when not using `--follow`.',
      default: 100,
      min: 1,
    }),
  };

  async run(): Promise<void> {
    const { flags } = await this.parse(ChromeConsoleLog);
    this.setParsedFlags(flags);
    await this.withAuth(async () => {
      const { client } = await this.resolveChromeClient(flags.id);
      // Resolves to whether this command started the capture. A capture another client started
      // keeps running when this command ends, so only this command's own capture gets a stop.
      const started = client.startAppLogCapture().then(
        () => true,
        (e: unknown) => {
          const message = e instanceof Error ? e.message : String(e);
          if (!/already running/.test(message))
            throw new Error(`Could not start a console capture: ${message}`);
          return false;
        },
      );
      // The stop waits for the start, so a quit while the capture starts still stops it, and it
      // runs once.
      let stopRequest: Promise<boolean> | undefined;
      const stop = () =>
        (stopRequest ??= started.then(
          (own) => (own ? client.stopAppLogCapture().then(() => true) : false),
          () => false,
        ));
      const interrupt = interruption(() => stopBeforeQuitting('console capture', stop));
      try {
        let own: boolean;
        try {
          own = await started;
        } catch (e) {
          this.error(e instanceof Error ? e.message : String(e));
        }
        if (!own) this.warn('Attaching to the console capture already running.');
        if (!flags.follow) {
          const lines = await replayedLines(client.streamAppLogCapture.bind(client), interrupt.signalled);
          if (!lines) return;
          const recent = lines.slice(-flags.tail);
          if (flags.json) this.outputJson(recent);
          else for (const line of recent) process.stdout.write(formatConsoleLine(line) + '\n');
          return;
        }
        let close = () => {};
        try {
          await new Promise<void>((resolve, reject) => {
            void interrupt.signalled.then(resolve);
            close = client.streamAppLogCapture({
              onLine: (line) => {
                if (flags.json) this.outputEvent(line);
                else process.stdout.write(formatConsoleLine(line) + '\n');
              },
              // Called once, when the stream has closed for good.
              onError: reject,
            });
          });
        } finally {
          close();
        }
      } finally {
        await stop().catch(() => {
          // The instance may already be gone; nothing to clean up then.
        });
        interrupt.release();
      }
    });
  }
}

type StreamAppLog = (handlers: {
  onLine: (line: SessionLogLine) => void;
  onReplayed?: () => void;
  onError?: (error: Error) => void;
}) => () => void;

/**
 * The lines the capture holds now: its stream's replay, up to the marker that ends it. An
 * interrupt ends the wait with nothing to print.
 */
function replayedLines(
  stream: StreamAppLog,
  interrupted: Promise<void>,
): Promise<SessionLogLine[] | undefined> {
  return new Promise((resolve, reject) => {
    const lines: SessionLogLine[] = [];
    const close = stream({
      onLine: (line) => lines.push(line),
      onReplayed: () => {
        close();
        resolve(lines);
      },
      onError: (error) => {
        close();
        reject(error);
      },
    });
    void interrupted.then(() => {
      close();
      resolve(undefined);
    });
  });
}

/** A console line with its level, such as `[error] TypeError: x is undefined`. */
export function formatConsoleLine(line: SessionLogLine): string {
  return line.level ? `[${line.level}] ${line.line}` : line.line;
}
