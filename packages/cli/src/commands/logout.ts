import { forgetSession } from '../lib/session';
import { BaseCommand } from '../base-command';
import { clearApiKey, readConfig } from '../lib/config';
import { resetTelemetryIdentity } from '../lib/telemetry';

export default class Logout extends BaseCommand {
  static summary = 'Log out of Limrun';
  static description = 'Revoke this login and remove stored credentials.';
  static examples = ['<%= config.bin %> logout'];
  static flags = { ...BaseCommand.baseFlags };

  async run(): Promise<void> {
    const { flags } = await this.parse(Logout);
    this.setParsedFlags(flags);
    const revoked = await forgetSession(readConfig().apiEndpoint);
    if (!revoked)
      this.warn('Local session removed. Check Devices & sessions in the console to confirm revocation.');
    clearApiKey();
    resetTelemetryIdentity();
    this.outputResult({ ok: true }, 'Logged out.');
  }
}
