import { BaseCommand } from '../../base-command';
import { desktopIdFlag } from '../../lib/desktop-platform';
import { sessionArtifactTable } from '../../lib/session-artifacts';

export default class ChromeConsoleLogs extends BaseCommand {
  static summary = 'List persisted console captures of a Chrome instance';
  static description =
    "List console captures persisted with the SDK's `startAppLogCapture({ persist: true })`. Each entry is a JSONL " +
    'file of console lines, with a short-lived download URL in `--json` output. Captures outlive the instance ' +
    'until their TTL expires.';
  static examples = [
    '<%= config.bin %> chrome console-logs',
    '<%= config.bin %> chrome console-logs --id <instance-ID> --json',
  ];

  static flags = {
    ...BaseCommand.baseFlags,
    id: desktopIdFlag('chrome'),
  };

  async run(): Promise<void> {
    const { flags } = await this.parse(ChromeConsoleLogs);
    this.setParsedFlags(flags);
    await this.withAuth(async () => {
      const artifacts = await this.client.chromeInstances.listAppLogs(
        this.resolvePlatformTarget('chrome', flags.id).id,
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
