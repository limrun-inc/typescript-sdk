import { Flags } from '@oclif/core';
import { BaseCommand } from '../../base-command';
import { sessionArtifactTable } from '../../lib/session-artifacts';

export default class AndroidPerfCaptures extends BaseCommand {
  static summary = 'List saved performance captures of an Android instance';
  static description =
    "List performance captures saved by `lim android create --perf` or the SDK. Each entry is a JSONL file with one CPU and memory sample per running app per second, with a short-lived download URL in `--json` output.\n\nUse --battery to list the battery estimate saved beside each capture instead: one sample per second of the whole device and each app, counted from the capture's start.";
  static examples = [
    '<%= config.bin %> android perf-captures',
    '<%= config.bin %> android perf-captures --id <instance-ID> --json',
    '<%= config.bin %> android perf-captures --battery --json',
  ];

  static flags = {
    ...BaseCommand.baseFlags,
    id: Flags.string({
      description: 'Android instance ID to list. Defaults to the last created Android instance.',
    }),
    battery: Flags.boolean({
      description: 'List the saved battery estimates instead of the performance samples.',
      default: false,
    }),
  };

  async run(): Promise<void> {
    const { flags } = await this.parse(AndroidPerfCaptures);
    this.setParsedFlags(flags);

    await this.withAuth(async () => {
      const id = this.resolveAndroidInstance(flags.id).id;
      const artifacts =
        flags.battery ?
          await this.client.androidInstances.listBatteryCaptures(id)
        : await this.client.androidInstances.listPerformanceCaptures(id);
      if (flags.json) {
        this.outputJson(artifacts);
        return;
      }
      const { headers, rows } = sessionArtifactTable(artifacts);
      this.outputTable(headers, rows);
    });
  }
}
