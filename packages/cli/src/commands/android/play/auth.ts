import { PLAY_CONSOLE_SCOPE, PLAY_DEVELOPER_APP_SCOPE } from '@limrun/play-auth';
import { Flags } from '@oclif/core';
import { BaseCommand } from '../../../base-command';
import { authenticateGoogle, readGoogleDesktopClient } from '../../../lib/google-auth';
import { LIMRUN_GOOGLE_DESKTOP_CLIENT } from '../../../lib/google-desktop-client';
import {
  GOOGLE_PLAY_OAUTH_SECRET_NAME,
  LimrunSigningSecretStore,
  withAuthRetries,
} from '../../../lib/limrun-signing-store';

export default class PlayAuth extends BaseCommand {
  static summary = "Sign in to Google Play and save the login in your organization's Limrun secrets";
  static description =
    'Open your browser to authorize Limrun for Google Play. Saves the refresh token as a Limrun secret ' +
    '(GOOGLE_PLAY_OAUTH by default), which gradle builds with --upload-to-playstore read themselves. ' +
    'Anyone allowed to read that secret can publish as you, so use a personal organization or restrict ' +
    'its permissions. Run on the same computer as your browser. Your Google account must have access to ' +
    'the app in Play Console.';
  static examples = ['<%= config.bin %> android play auth'];
  static flags = {
    ...BaseCommand.baseFlags,
    'console-scope': Flags.string({
      description:
        'Additional scope for experimental signing enrollment. Requires Google approval for your OAuth client.',
      options: [PLAY_CONSOLE_SCOPE, PLAY_DEVELOPER_APP_SCOPE],
    }),
    'secret-name': Flags.string({
      description: 'Name of the Limrun secret to save the login as.',
      default: GOOGLE_PLAY_OAUTH_SECRET_NAME,
    }),
    'client-config': Flags.string({
      description: 'Use your own Desktop app OAuth client JSON instead of the bundled Limrun client.',
    }),
  };

  async run(): Promise<void> {
    const { flags } = await this.parse(PlayAuth);
    this.setParsedFlags(flags);
    const client =
      flags['client-config'] ?
        await readGoogleDesktopClient(flags['client-config'])
      : LIMRUN_GOOGLE_DESKTOP_CLIENT;
    // Check the Limrun login first, so a sign-in prompt does not follow the browser consent.
    await this.withAuth(() => this.client.secrets.list({ limit: 1 }));
    await authenticateGoogle(
      client,
      async (url) => {
        // Authentication needs this URL even when quiet or JSON output is requested.
        process.stderr.write(`Open this URL in your browser to sign in to Google:\n${url}\n`);
        const importEsm = new Function('specifier', 'return import(specifier)') as (
          specifier: string,
        ) => Promise<typeof import('open')>;
        try {
          const { default: open } = await importEsm('open');
          await open(url);
        } catch {
          // The printed URL lets the user continue if no browser opener is available.
        }
      },
      withAuthRetries(
        () => new LimrunSigningSecretStore(this.client),
        (fn) => this.withAuth(fn),
      ),
      fetch,
      flags['console-scope'] as typeof PLAY_CONSOLE_SCOPE | typeof PLAY_DEVELOPER_APP_SCOPE | undefined,
      flags['secret-name'],
    );
    if (flags.json) this.outputJson({ secret: flags['secret-name'] });
    else this.info(`Saved the Google Play login as the secret ${flags['secret-name']}.`);
  }
}
