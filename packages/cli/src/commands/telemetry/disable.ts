import { BaseCommand } from '../../base-command';
import { CONFIG_KEYS, writeConfig } from '../../lib/config';

export default class TelemetryDisable extends BaseCommand {
  static summary = 'Turn usage reports off';
  static description =
    'Stop the CLI from sending usage reports from this machine. The choice is saved, so it also covers later logins and updates. In CI, set LIM_DISABLE_TELEMETRY=1 or DO_NOT_TRACK=1 instead.';
  static examples = ['<%= config.bin %> telemetry disable'];
  static flags = { json: BaseCommand.baseFlags.json, quiet: BaseCommand.baseFlags.quiet };

  async run(): Promise<void> {
    const { flags } = await this.parse(TelemetryDisable);
    this.setParsedFlags(flags);
    writeConfig({ [CONFIG_KEYS.telemetry]: 'disabled' });
    this.outputResult({ enabled: false }, 'Telemetry is off.');
  }
}
