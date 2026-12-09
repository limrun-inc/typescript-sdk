import { Flags } from '@oclif/core';
import { SessionStreamRejectedError } from '@limrun/api';
import { BaseCommand } from '../../base-command';
import { parseDurationSeconds } from '../../lib/duration';
import {
  resolveAndroidConnection,
  streamAndroidBatteryEstimate,
  streamAndroidPerformance,
} from '../../lib/instance-client-factory';
import {
  HISTORY,
  HISTORY_SECONDS,
  followBattery,
  followPerformance,
  reportBattery,
  reportPerformance,
  type OpenBatteryStream,
  type OpenPerformanceStream,
  type PerformanceOutput,
} from '../../lib/performance-report';

export default class AndroidPerf extends BaseCommand {
  static summary = 'Show the CPU and memory of apps running on an Android instance';
  static description =
    "Print each app's CPU, memory footprint and its peak, thread count, disk rates and busiest threads. The instance " +
    'samples the main process of every app you installed once a second and keeps the last ten minutes, so the ' +
    'command answers at once and exits. Apps that stopped in that time are listed as stopped. Preinstalled ' +
    "apps are not measured, and CPU counts one busy core as 100%. Memory is the app's anonymous and shared " +
    'memory in RAM plus swap, without file-backed pages such as code.\n\n' +
    'Use --since to summarize part of that history (average and highest CPU, highest memory), and --follow to ' +
    'stream new samples until interrupted. Saved captures come from `lim android create --perf`; list them with ' +
    '`lim android perf-captures`.\n\n' +
    "Use --battery to estimate battery use instead: how much of a reference phone's battery the whole " +
    'instance would have used, split by part (screen, CPU, Wi-Fi, camera, audio and others). An emulator ' +
    'draws no battery, so this prices the time each part was in use with the power figures the phone ' +
    "ships. The estimate runs from the instance's start, and apps see a full battery off its charger. " +
    'Time a test spends with a charger set through dumpsys battery uses no battery.';
  static examples = [
    '<%= config.bin %> android perf',
    '<%= config.bin %> android perf --app com.example.myapp --since 2m',
    '<%= config.bin %> android perf --since 5m --json',
    '<%= config.bin %> android perf --follow',
    '<%= config.bin %> android perf --battery',
    '<%= config.bin %> android perf --battery --since 2m --json',
  ];

  static flags = {
    ...BaseCommand.baseFlags,
    id: Flags.string({
      description: 'Android instance ID to target. Defaults to the last created Android instance.',
    }),
    app: Flags.string({
      description: 'Only report this package name.',
    }),
    since: Flags.string({
      description: `Summarize this much recent history, as a duration like 2m or 30s (at most ${HISTORY}).`,
      exclusive: ['follow'],
    }),
    follow: Flags.boolean({
      description: 'Stream new samples, one per app per second, until interrupted.',
      default: false,
    }),
    battery: Flags.boolean({
      description: "Estimate the instance's battery use on a reference phone instead of listing apps.",
      default: false,
      exclusive: ['app'],
    }),
  };

  async run(): Promise<void> {
    const { flags } = await this.parse(AndroidPerf);
    this.setParsedFlags(flags);
    const windowSeconds = flags.since ? parseDurationSeconds(flags.since) : undefined;
    if (windowSeconds !== undefined && windowSeconds > HISTORY_SECONDS) {
      this.error(`--since can reach back at most ${HISTORY}; the instance keeps no more history.`);
    }

    // A replacement has no apps to measure, so a deleted instance is reported, not replaced.
    await this.withAuth(
      async () => {
        const resolvedInstance = this.resolveAndroidInstance(flags.id);
        const connection = await resolveAndroidConnection(this.client, resolvedInstance);
        try {
          const open: OpenPerformanceStream = (handlers) => streamAndroidPerformance(connection, handlers);
          const out: PerformanceOutput = {
            outputJson: (value) => this.outputJson(value),
            outputEvent: (value) => this.outputEvent(value),
            outputTable: (headers, rows) => this.outputTable(headers, rows),
            info: (message) => this.info(message),
          };
          if (flags.battery) {
            const openBattery: OpenBatteryStream = (handlers) =>
              streamAndroidBatteryEstimate(connection, handlers);
            const batteryOut = { ...out, output: (message: string) => this.output(message) };
            if (flags.follow) {
              await followBattery(openBattery, batteryOut, flags.json);
            } else {
              await reportBattery(openBattery, batteryOut, {
                windowSeconds,
                since: flags.since,
                json: flags.json,
              });
            }
            return;
          }
          if (flags.follow) {
            await followPerformance(open, out, flags.app, flags.json);
            return;
          }
          await reportPerformance(open, out, {
            app: flags.app,
            windowSeconds,
            since: flags.since,
            json: flags.json,
            measured: 'Only apps you install are measured.',
          });
        } catch (err) {
          if (err instanceof SessionStreamRejectedError && err.status === 404) {
            // The router answers 404 for a deleted instance, and a runtime for a stream it lacks. The
            // API tells which: a deleted instance throws NotFoundError here, which withAuth reports.
            await this.client.androidInstances.get(resolvedInstance.id);
            if (flags.battery) {
              this.error(
                'This instance has no battery estimate: its Android image does not support it yet. ' +
                  'Create a new instance, or try another Android version.',
              );
            }
            this.error(
              'This instance runs a runtime from before app performance. Create a new instance to measure its apps.',
            );
          }
          throw err;
        }
      },
      { createReplacement: false },
    );
  }
}
