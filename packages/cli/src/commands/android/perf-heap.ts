import fs from 'fs';
import path from 'path';
import { Flags } from '@oclif/core';
import { AppProfilingUnavailableError } from '@limrun/api';
import { BaseCommand } from '../../base-command';
import { dumpAndroidHeap, resolveAndroidConnection } from '../../lib/instance-client-factory';

export default class AndroidPerfHeap extends BaseCommand {
  static summary = "Save a running app's Java heap from an Android instance";
  static description =
    'Save the Java heap of a running app as an hprof file, to find what leaks and what holds it. Open it in ' +
    "Android Studio's profiler, or with LeakCanary's `shark-cli`. Android collects garbage first, then stops " +
    'the app for about a second, longer with a large heap.\n\n' +
    'Android allows this for debuggable apps only, so install a debug build. The file holds everything the app ' +
    'had in memory, such as tokens and user data.';
  static examples = [
    '<%= config.bin %> android perf-heap',
    '<%= config.bin %> android perf-heap --app com.example.myapp -o leak.hprof',
  ];

  static flags = {
    ...BaseCommand.baseFlags,
    id: Flags.string({
      description: 'Android instance ID to target. Defaults to the last created Android instance.',
    }),
    app: Flags.string({
      description: 'Package name of the running app. Defaults to the app on screen.',
    }),
    output: Flags.string({
      char: 'o',
      description: 'Local path to save the heap dump to.',
      default: 'heap.hprof',
    }),
  };

  async run(): Promise<void> {
    const { flags } = await this.parse(AndroidPerfHeap);
    this.setParsedFlags(flags);

    // A replacement has no apps to dump, so a deleted instance is reported, not replaced.
    await this.withAuth(
      async () => {
        const resolvedInstance = this.resolveAndroidInstance(flags.id);
        const connection = await resolveAndroidConnection(this.client, resolvedInstance);
        const localPath = path.resolve(flags.output);
        try {
          await dumpAndroidHeap(connection, localPath, { bundleId: flags.app });
        } catch (err) {
          if (err instanceof AppProfilingUnavailableError) {
            await this.explainRuntime404(
              resolvedInstance,
              'This instance runs a runtime from before heap dumps. Create a new instance to profile its apps.',
            );
          }
          throw err;
        }
        if (flags.json) {
          this.outputJson({ localPath, bytes: fs.statSync(localPath).size });
        } else {
          this.output(localPath);
        }
      },
      { createReplacement: false },
    );
  }
}
