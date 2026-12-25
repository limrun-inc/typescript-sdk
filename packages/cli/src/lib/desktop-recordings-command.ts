import { BaseCommand } from '../base-command';
import { desktopIdFlag, desktopLabels, type ScreenPlatform } from './desktop-platform';
import { sessionArtifactTable } from './session-artifacts';

/** The commands that persist a platform's screen recordings. */
const persistedWith: Record<ScreenPlatform, string> = {
  macos: '`lim macos record start --persist` or `lim macos create --record`',
  windows: '`lim windows record start --persist`',
  chrome: '`lim chrome record start --persist`',
};

/** `lim <platform> recordings`: the instance's persisted screen recordings. */
export function desktopRecordingsCommand(platform: ScreenPlatform): typeof BaseCommand {
  const label = desktopLabels[platform];
  return class DesktopRecordings extends BaseCommand {
    static summary = `List persisted screen recordings of a ${label} instance`;
    static description = `List screen recordings persisted with ${persistedWith[platform]}. Each entry carries a short-lived download URL in \`--json\` output. Recordings outlive the instance until their TTL expires.`;
    static examples = [
      `<%= config.bin %> ${platform} recordings`,
      `<%= config.bin %> ${platform} recordings --id <instance-ID> --json`,
    ];

    static flags = {
      ...BaseCommand.baseFlags,
      id: desktopIdFlag(platform),
    };

    async run(): Promise<void> {
      const { flags } = await this.parse(DesktopRecordings);
      this.setParsedFlags(flags);
      await this.withAuth(async () => {
        const instances = {
          macos: this.client.macosInstances,
          windows: this.client.windowsInstances,
          chrome: this.client.chromeInstances,
        }[platform];
        const artifacts = await instances.listRecordings(this.resolvePlatformTarget(platform, flags.id).id);
        if (flags.json) {
          this.outputJson(artifacts);
          return;
        }
        const { headers, rows } = sessionArtifactTable(artifacts);
        this.outputTable(headers, rows);
      });
    }
  };
}
