import { Args } from '@oclif/core';
import { type SimulatorBuildStatus, type SimulatorStatus } from '@limrun/api';
import { BaseCommand } from '../../base-command';
import { loadLastXcodeInstance } from '../../lib/config';

export default class XcodeGet extends BaseCommand {
  static summary = 'Get details for a specific Xcode instance';
  static description =
    'Fetch detailed metadata for a single Xcode sandbox instance, including region, state, and display name. Falls back to listing all Xcode instances when no ID is given and no recent target is remembered. Use `--json` to inspect the full API response.';
  static examples = ['<%= config.bin %> xcode get', '<%= config.bin %> xcode get <ID> --json'];

  static args = {
    id: Args.string({
      description:
        'Xcode instance ID to fetch. Defaults to the last created Xcode target; lists all instances when none is remembered.',
      required: false,
    }),
  };

  static flags = { ...BaseCommand.baseFlags, id: BaseCommand.instanceIdFlag };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(XcodeGet);
    const requestedId = this.requestedInstanceId(args.id, flags.id);
    this.setParsedFlags(flags);

    if (!requestedId && !loadLastXcodeInstance()) {
      this.info('No recent Xcode target found. Listing Xcode instances instead.');
      await this.runListFallback('xcode:list');
      return;
    }

    await this.withAuth(async () => {
      const target = await this.resolveXcodeTarget(requestedId);
      const simulatorStatus = await (await this.resolveXcodeClient(target)).getSimulator();
      if (flags.json) {
        this.outputJson({ ...target, simulator: simulatorStatus });
      } else {
        this.output(`ID: ${target.id}`);
        this.output(`Type: Xcode sandbox`);
        this.output(`Name: ${target.metadata?.displayName || ''}`);
        this.output(`Region: ${target.spec?.region || ''}`);
        this.output(`State: ${target.status?.state || ''}`);
        this.output(`Console URL: ${this.consoleStreamUrl(target.id)}`);
        if (target.apiUrl) this.output(`API URL: ${target.apiUrl}`);
        this.outputSimulatorStatus(simulatorStatus);
      }
    });
  }

  private outputSimulatorStatus(status: SimulatorStatus): void {
    if (!status.attached) {
      this.output('Simulator: not attached');
      if (status.latestBuild) {
        this.output(`Latest Simulator Build: ${formatBuild(status.latestBuild)}`);
      }
      return;
    }

    const iosInstanceId = status.simulator?.iosInstanceId;
    this.output(`Simulator: attached${iosInstanceId ? ` (${iosInstanceId})` : ''}`);
    if (status.latestBuild) {
      this.output(`Latest Simulator Build: ${formatBuild(status.latestBuild)}`);
    }
  }
}

function formatBuild(build: SimulatorBuildStatus): string {
  const bundle = build.bundleId ? `, bundle=${build.bundleId}` : '';
  return `${build.buildId} (${build.installState}${bundle})`;
}
