import { appStoreConnectApiKeySecretName, ensureAppStoreConnectApiKeySecret } from '@limrun/apple-auth';
import { LimrunSigningSecretStore, withAuthRetries } from '../../../lib/limrun-signing-store';
import { BaseCommand } from '../../../base-command';
import { appleSessionFlags, withAppleSession } from '../../../lib/apple-session';

export default class AppleAuth extends BaseCommand {
  static summary = "Sign in to Apple and save an App Store Connect key in your organization's Limrun secrets";
  static description =
    'Creates or reuses an ADMIN API key for cloud signing and uploads, and saves it as the secret <team>/APP_STORE_CONNECT_API_KEY. Builds read it themselves, so the key does not stay on this computer. Never saves your Apple password. The Apple sign-in stays open in memory for 15 minutes, so other lim ios apple commands can reuse it. Requires an interactive terminal, an Apple team administrator and secret write permission.';
  static flags = { ...BaseCommand.baseFlags, ...appleSessionFlags };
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
      await withAppleSession(relayToken, store, flags, async ({ relay, team }) => {
        const result = await ensureAppStoreConnectApiKeySecret({
          relay,
          teamId: team!.teamId,
          providerId: team!.providerId,
          secretStore: store,
          nickname: 'Lim CLI',
          roles: ['ADMIN'],
        });
        const secret = appStoreConnectApiKeySecretName(team!.teamId);
        this.outputResult(
          { teamId: team!.teamId, keyId: result.keyId, secret },
          `Saved the App Store Connect key for team ${team!.teamId} as the secret ${secret}.`,
        );
      });
    });
  }
}
