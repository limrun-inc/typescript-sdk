import { Flags } from '@oclif/core';
import { BaseCommand } from '../../../base-command';

export default class MacosSimulators extends BaseCommand {
  static summary = 'List the iOS simulators running in a macOS instance';
  static description =
    'List the iOS simulators booted inside the macOS instance with `xcrun simctl`, Xcode or Simulator.app. ' +
    'A simulator is booted once iOS has finished booting and it takes commands; until then it is booting. ' +
    'Pass a booted one to `lim macos simulators use` to drive it with `lim ios` commands.';
  static examples = [
    '<%= config.bin %> macos simulators',
    '<%= config.bin %> macos simulators --id <instance-ID> --json',
  ];

  static flags = {
    ...BaseCommand.baseFlags,
    id: Flags.string({ description: 'macOS instance ID. Defaults to the last created macOS instance.' }),
  };

  async run(): Promise<void> {
    const { flags } = await this.parse(MacosSimulators);
    this.setParsedFlags(flags);
    await this.withAuth(async () => {
      const { result: simulators } = await this.runMacosCommand(flags.id, 'list-simulators', [], (client) =>
        client.listSimulators(),
      );
      if (flags.json) {
        this.outputJson(simulators);
        return;
      }
      if (simulators.length === 0) {
        this.info(
          'No simulators are running. Boot one in the instance, for example with `xcrun simctl boot`.',
        );
        return;
      }
      this.outputTable(
        ['UDID', 'Name', 'Runtime', 'State'],
        simulators.map((sim) => [sim.udid, sim.name, runtimeName(sim.runtime), sim.state]),
      );
    });
  }
}

/** `com.apple.CoreSimulator.SimRuntime.iOS-27-2` as `iOS 27.2`. */
export function runtimeName(runtime: string): string {
  const match = /SimRuntime\.([A-Za-z]+)-([\d-]+)$/.exec(runtime);
  return match ? `${match[1]} ${match[2]!.replace(/-/g, '.')}` : runtime;
}
