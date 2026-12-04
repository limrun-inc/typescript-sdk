import { LimrunSigningSecretStore, withAuthRetries } from '../../../lib/limrun-signing-store';
import { BaseCommand } from '../../../base-command';
import { appleSessionFlags, withAppleSession } from '../../../lib/apple-session';

export default class AppleAuth extends BaseCommand {
  static summary = 'Sign in to Apple for 15 minutes';
  static description =
    'Signs in with your Apple Account password and verification code, or reports the sign-in from the last 15 minutes. A background lim process keeps the session in memory until then, so other lim ios apple commands run without asking again from any shell your user opens on this computer. Never saves your password or the session, and changes nothing in your Apple account. Signing in requires an interactive terminal.';
  static examples = [
    '<%= config.bin %> ios apple auth',
    '<%= config.bin %> ios apple auth --account you@example.com',
  ];
  static flags = {
    ...BaseCommand.baseFlags,
    account: appleSessionFlags.account,
    'registry-endpoint': appleSessionFlags['registry-endpoint'],
  };
  async run(): Promise<void> {
    const { flags } = await this.parse(AppleAuth);
    this.setParsedFlags(flags);
    await this.withAuth(async () => {
      const store = withAuthRetries(
        () => new LimrunSigningSecretStore(this.client),
        (fn) => this.withAuth(fn),
      );
      const relayToken = async () =>
        (await this.client.accessTokens.create({ scopes: ['applerelay:*:connect'] })).token;
      await withAppleSession(
        relayToken,
        store,
        flags,
        async ({ session }) => {
          const expiresAt = new Date(session.expiresAt);
          this.outputResult(
            { account: session.account, expiresAt: expiresAt.toISOString() },
            `Signed in to Apple as ${session.account} until ${expiresAt.toLocaleTimeString()}.`,
          );
        },
        false,
      );
    });
  }
}
