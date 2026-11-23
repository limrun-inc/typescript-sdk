import { Flags } from '@oclif/core';
import { Ios } from '@limrun/api';
import { BaseCommand } from '../../base-command';
import { formatBinaryBytes } from '../../lib/bytes';
import { getIosInstanceClient } from '../../lib/instance-client-factory';

export default class IosPerfMemory extends BaseCommand {
  static summary = "Report a running app's leaks, heap and memory regions on an iOS instance";
  static description =
    "Print a running app's memory footprint, the allocations it leaked, its heap by class and its " +
    'memory regions: where the memory `lim ios perf` shows has gone. The app keeps running. Only apps ' +
    'you installed can be inspected, and one memory report or stack sample runs at a time.\n\n' +
    'For an app built without debugging enabled, the leak report names leaked objects but leaves out ' +
    'their contents.';
  static examples = [
    '<%= config.bin %> ios perf-memory',
    '<%= config.bin %> ios perf-memory --app com.example.myapp',
    '<%= config.bin %> ios perf-memory --json',
  ];

  static flags = {
    ...BaseCommand.baseFlags,
    id: Flags.string({
      description: 'iOS instance ID to target. Defaults to the last created iOS instance.',
    }),
    app: Flags.string({
      description: 'Bundle ID of the running app. Defaults to the app launched last.',
    }),
  };

  async run(): Promise<void> {
    const { flags } = await this.parse(IosPerfMemory);
    this.setParsedFlags(flags);

    // A replacement has no apps to inspect, so a deleted instance is reported, not replaced.
    await this.withAuth(
      async () => {
        const resolvedInstance = this.resolveIosInstance(flags.id);
        const { client, disconnect } = await getIosInstanceClient(this.client, resolvedInstance);
        try {
          const report = await client.memoryReport({ bundleId: flags.app });
          if (flags.json) {
            this.outputJson(report);
            return;
          }
          const leaks =
            report.leakCount === undefined ?
              'see the report below'
            : `${report.leakCount} (${formatBinaryBytes(report.leakedBytes ?? 0)})`;
          process.stdout.write(
            `${report.bundleId} (pid ${report.pid})\n` +
              `Footprint  ${formatBinaryBytes(report.footprintBytes)} (peak ${formatBinaryBytes(
                report.peakFootprintBytes,
              )})\n` +
              `Leaks      ${leaks}\n` +
              `\n== Leaks ==\n${report.leaks}` +
              `\n== Heap by class ==\n${report.heap}` +
              `\n== Memory regions ==\n${report.regions}`,
          );
        } catch (err) {
          if (err instanceof Ios.AppProfilingUnavailableError) {
            // The router answers 404 for a deleted instance, and a runtime for an operation it lacks.
            // The API tells which: a deleted instance throws NotFoundError here, which withAuth reports.
            await this.client.iosInstances.get(resolvedInstance.id);
            this.error(
              'This instance runs a runtime from before memory reports. Create a new instance to profile its apps.',
            );
          }
          throw err;
        } finally {
          disconnect();
        }
      },
      { createReplacement: false },
    );
  }
}
