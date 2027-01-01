import { BaseCommand } from '../base-command';
import { readConfig } from '../lib/config';
import { login } from '../lib/auth';

const VERSION = require('../../package.json').version;

export default class Login extends BaseCommand {
  static summary = 'Log in to Limrun';
  static description =
    'Open your browser to authenticate with Limrun and store the resulting API key locally for future CLI commands. ' +
    'To configure external workloads, an organization admin can select Manage workload identity during approval.';
  static examples = [
    '<%= config.bin %> login',
    {
      description: 'Print the link and phrase to approve as a JSON line, then another line after approval',
      command: '<%= config.bin %> login --json',
    },
  ];
  static flags = { ...BaseCommand.baseFlags };

  async run(): Promise<void> {
    const { flags } = await this.parse(Login);
    this.setParsedFlags(flags);
    const config = readConfig();
    this.info('Authenticating with Limrun...');
    await login(config.apiEndpoint, config.consoleEndpoint, VERSION, {
      // Nobody can approve a login whose link --quiet hides, so these lines always print.
      log: (message) => this.output(message),
      ...(flags.json && { onLink: (link) => this.outputEvent({ type: 'approval_required', ...link }) }),
    });
    if (flags.json) this.outputEvent({ type: 'logged_in' });
    else this.info('Authentication successful.');
  }
}
