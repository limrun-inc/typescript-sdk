import { Args, Flags } from '@oclif/core';
import { BaseCommand } from '../../../base-command';
import { setLastInstance } from '../../../lib/config';
import { buildManualInstanceRecord } from '../../../lib/set-instance';

export default class MacosSimulatorsUse extends BaseCommand {
  static summary = 'Drive an iOS simulator in a macOS instance with lim ios commands';
  static description =
    'Pin an iOS simulator booted inside the macOS instance as the target of subsequent `lim ios` commands, ' +
    'such as `lim ios screenshot`, `lim ios tap` and `lim ios element-tree`. Find the simulator with ' +
    '`lim macos simulators`; it must be booted. Commands reach it through the macOS instance, so they stop ' +
    'working when the simulator shuts down or the instance stops.';
  static examples = [
    '<%= config.bin %> macos simulators use 4A5191B7-68B2-465C-B194-A8CDFCCC7B45',
    '<%= config.bin %> macos simulators use "iPhone 17 Pro" --id <instance-ID>',
  ];

  static args = {
    simulator: Args.string({
      description: 'The UDID or name of a simulator from `lim macos simulators`.',
      required: true,
    }),
  };

  static flags = {
    ...BaseCommand.baseFlags,
    id: Flags.string({ description: 'macOS instance ID. Defaults to the last created macOS instance.' }),
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(MacosSimulatorsUse);
    this.setParsedFlags(flags);
    await this.withAuth(async () => {
      const { id, result: simulators } = await this.runMacosCommand(
        flags.id,
        'list-simulators',
        [],
        (client) => client.listSimulators(),
      );
      const wanted = args.simulator.toUpperCase();
      const byUdid = simulators.filter((sim) => sim.udid.toUpperCase() === wanted);
      const matches = byUdid.length > 0 ? byUdid : simulators.filter((sim) => sim.name === args.simulator);
      if (matches.length === 0) {
        this.error(
          `No simulator ${args.simulator} is running in ${id}. List them with: lim macos simulators --id ${id}`,
        );
      }
      if (matches.length > 1) {
        this.error(
          `${matches.length} simulators are named ${args.simulator}. Pass a UDID from: lim macos simulators --id ${id}`,
        );
      }
      const simulator = matches[0]!;
      if (simulator.state !== 'booted') {
        this.error(
          `${simulator.name} is still booting. Try again once \`lim macos simulators\` shows it booted.`,
        );
      }

      const { apiUrl, token } = await this.desktopConnection(
        this.resolveMacosTarget(flags.id),
        this.client.macosInstances,
      );
      // The macOS instance serves each simulator's iOS API under a path of its own, with the instance's token.
      const record = buildManualInstanceRecord({
        type: 'ios',
        apiUrl: `${apiUrl}/simulators/${encodeURIComponent(simulator.udid)}`,
        token,
      });
      setLastInstance(record);

      if (flags.json) {
        this.outputJson({ id: record.id, type: record.type, apiUrl: record.apiUrl, udid: simulator.udid });
        return;
      }
      this.output(
        `Set ${simulator.name} (${simulator.udid}) as the target iOS instance${this.scopeSuffix()}.`,
      );
      this.info('Subsequent `lim ios` commands will drive it.');
    });
  }
}
