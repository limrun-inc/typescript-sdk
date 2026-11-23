import { Flags } from '@oclif/core';
import { Ios } from '@limrun/api';
import { BaseCommand } from '../../base-command';
import { parseDurationSeconds } from '../../lib/duration';
import { getIosInstanceClient } from '../../lib/instance-client-factory';

// The instance samples for at most this long in one call.
const MAX_SECONDS = 30;

export default class IosPerfStacks extends BaseCommand {
  static summary = "Sample a running app's call stacks on an iOS instance";
  static description =
    'Sample every thread of a running app for a few seconds and print the call tree, heaviest first: ' +
    'which of your code is busy when `lim ios perf` shows high CPU. The app keeps running. Only apps you ' +
    'installed can be sampled, and one sample or memory report runs at a time.\n\n' +
    'The simulator runs on a Mac, so the report shows where time goes, not how long the same work takes ' +
    'on a device. Use `lim ios perf-memory` for leaks and the heap.';
  static examples = [
    '<%= config.bin %> ios perf-stacks',
    '<%= config.bin %> ios perf-stacks --app com.example.myapp --duration 10s',
    '<%= config.bin %> ios perf-stacks --json',
  ];

  static flags = {
    ...BaseCommand.baseFlags,
    id: Flags.string({
      description: 'iOS instance ID to target. Defaults to the last created iOS instance.',
    }),
    app: Flags.string({
      description: 'Bundle ID of the running app. Defaults to the app launched last.',
    }),
    duration: Flags.string({
      description: `How long to sample, as a duration like 5s (at most ${MAX_SECONDS}s).`,
      default: '5s',
    }),
  };

  async run(): Promise<void> {
    const { flags } = await this.parse(IosPerfStacks);
    this.setParsedFlags(flags);
    const durationSeconds = parseDurationSeconds(flags.duration);
    if (durationSeconds > MAX_SECONDS) {
      this.error(`--duration can be at most ${MAX_SECONDS}s.`);
    }

    // A replacement has no apps to sample, so a deleted instance is reported, not replaced.
    await this.withAuth(
      async () => {
        const resolvedInstance = this.resolveIosInstance(flags.id);
        const { client, disconnect } = await getIosInstanceClient(this.client, resolvedInstance);
        try {
          const sample = await client.sampleStacks({ bundleId: flags.app, durationSeconds });
          if (flags.json) {
            this.outputJson(sample);
            return;
          }
          this.info(`Sampled ${sample.bundleId} (pid ${sample.pid}) for ${sample.durationSeconds}s\n`);
          process.stdout.write(sample.report);
        } catch (err) {
          if (err instanceof Ios.AppProfilingUnavailableError) {
            // The router answers 404 for a deleted instance, and a runtime for an operation it lacks.
            // The API tells which: a deleted instance throws NotFoundError here, which withAuth reports.
            await this.client.iosInstances.get(resolvedInstance.id);
            this.error(
              'This instance runs a runtime from before stack samples. Create a new instance to profile its apps.',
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
