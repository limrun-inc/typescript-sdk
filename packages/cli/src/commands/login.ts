import { BaseCommand } from '../base-command';
import { readConfig } from '../lib/config';
import { login } from '../lib/auth';

const VERSION = require('../../package.json').version;

const workloadIdentityHint =
  'For CI/CD, use lim workload-identity setup to avoid storing a Limrun API key in the job. ' +
  'Manage workload identity is checked by default for organization admins. Clear it if this CLI should not manage providers and bindings.';

export default class Login extends BaseCommand {
  static summary = 'Log in to Limrun';
  static description =
    'Open your browser to authenticate with Limrun and store the resulting API key locally for future CLI commands. ' +
    workloadIdentityHint;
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
      ...(flags.json && {
        onLink: (link) => this.outputEvent({ type: 'approval_required', ...link, workloadIdentityHint }),
      }),
    });
    if (flags.json) this.outputEvent({ type: 'logged_in' });
    else this.info('Authentication successful.');
  }
}
