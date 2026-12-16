import { Flags } from '@oclif/core';
import { BaseCommand } from '../../base-command';
import { sessionArtifactTable } from '../../lib/session-artifacts';

export default class WindowsRecordings extends BaseCommand {
  static summary = 'List persisted screen recordings of a Windows instance';
  static description =
    'List screen recordings persisted with `lim windows record start --persist`. Each entry carries a short-lived download URL in `--json` output. Recordings outlive the instance until their TTL expires.';
  static examples = [
    '<%= config.bin %> windows recordings',
    '<%= config.bin %> windows recordings --id <instance-ID> --json',
  ];

  static flags = {
    ...BaseCommand.baseFlags,
    id: Flags.string({ description: 'Windows instance ID. Defaults to the last created Windows instance.' }),
  };

  async run(): Promise<void> {
    const { flags } = await this.parse(WindowsRecordings);
    this.setParsedFlags(flags);
    await this.withAuth(async () => {
      const artifacts = await this.client.windowsInstances.listRecordings(
        this.resolveWindowsTarget(flags.id).id,
      );
      if (flags.json) {
        this.outputJson(artifacts);
        return;
      }
      const { headers, rows } = sessionArtifactTable(artifacts);
      this.outputTable(headers, rows);
    });
  }
}
