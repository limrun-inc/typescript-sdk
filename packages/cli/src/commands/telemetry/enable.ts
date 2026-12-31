import { BaseCommand } from '../../base-command';
import { CONFIG_KEYS, writeConfig } from '../../lib/config';
import { telemetryDisabledByEnv } from '../../lib/telemetry';

export default class TelemetryEnable extends BaseCommand {
  static summary = 'Turn usage reports back on';
  static description = 'Undo `lim telemetry disable`.';
  static examples = ['<%= config.bin %> telemetry enable'];
  static flags = { json: BaseCommand.baseFlags.json, quiet: BaseCommand.baseFlags.quiet };

  async run(): Promise<void> {
    const { flags } = await this.parse(TelemetryEnable);
    this.setParsedFlags(flags);
    writeConfig({ [CONFIG_KEYS.telemetry]: 'enabled' });
    const enabled = !telemetryDisabledByEnv();
    this.outputResult(
      { enabled },
      enabled ? 'Telemetry is on.' : (
        'Saved, but LIM_DISABLE_TELEMETRY or DO_NOT_TRACK still turns telemetry off in this shell.'
      ),
    );
  }
}
