import { Flags } from '@oclif/core';
import { AppProfilingUnavailableError, type HeapUsage } from '@limrun/api';
import { BaseCommand } from '../../base-command';
import { formatBinaryBytes } from '../../lib/bytes';
import { reportAndroidMemory, resolveAndroidConnection } from '../../lib/instance-client-factory';

export default class AndroidPerfMemory extends BaseCommand {
  static summary = "Report a running app's heaps, activities and views on an Android instance";
  static description =
    "Print a running app's memory footprint, its Java and native heaps, how many activities and views it holds, " +
    "and Android's own `dumpsys meminfo` report: where the memory `lim android perf` shows has gone. The app keeps " +
    'running. Only apps you installed can be inspected, and one memory report or heap dump runs at a time.\n\n' +
    'An app that holds more activities than Android has open may be leaking them. Take a heap dump with ' +
    '`lim android perf-heap` to see what holds them.';
  static examples = [
    '<%= config.bin %> android perf-memory',
    '<%= config.bin %> android perf-memory --app com.example.myapp',
    '<%= config.bin %> android perf-memory --json',
  ];

  static flags = {
    ...BaseCommand.baseFlags,
    id: Flags.string({
      description: 'Android instance ID to target. Defaults to the last created Android instance.',
    }),
    app: Flags.string({
      description: 'Package name of the running app. Defaults to the app on screen.',
    }),
  };

  async run(): Promise<void> {
    const { flags } = await this.parse(AndroidPerfMemory);
    this.setParsedFlags(flags);

    // A replacement has no apps to inspect, so a deleted instance is reported, not replaced.
    await this.withAuth(
      async () => {
        const resolvedInstance = this.resolveAndroidInstance(flags.id);
        const connection = await resolveAndroidConnection(this.client, resolvedInstance);
        try {
          const report = await reportAndroidMemory(connection, { bundleId: flags.app });
          if (flags.json) {
            this.outputJson(report);
            return;
          }
          const footprint = formatBinaryBytes(report.footprintBytes);
          const peak = formatBinaryBytes(report.peakFootprintBytes);
          const activities = report.objects?.activities ?? '-';
          process.stdout.write(
            `${report.bundleId} (pid ${report.pid})\n` +
              `Footprint    ${footprint} (peak ${peak})\n` +
              `Java heap    ${formatHeap(report.javaHeap)}\n` +
              `Native heap  ${formatHeap(report.nativeHeap)}\n` +
              `Activities   ${activities} held, ${report.openActivities ?? '-'} open\n` +
              `Views        ${report.objects?.views ?? '-'}\n` +
              `\n== dumpsys meminfo ==\n${report.report.trimEnd()}\n`,
          );
        } catch (err) {
          if (err instanceof AppProfilingUnavailableError) {
            await this.explainRuntime404(
              resolvedInstance,
              'This instance runs a runtime from before memory reports. Create a new instance to profile its apps.',
            );
          }
          throw err;
        }
      },
      { createReplacement: false },
    );
  }
}

function formatHeap(heap: HeapUsage | undefined): string {
  if (!heap) return '-';
  return `${formatBinaryBytes(heap.allocatedBytes)} allocated of ${formatBinaryBytes(heap.sizeBytes)}`;
}
