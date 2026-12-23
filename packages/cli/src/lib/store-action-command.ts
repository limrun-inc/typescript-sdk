import { Command, type Interfaces } from '@oclif/core';
import { switchAppStoreConnectProvider } from '@limrun/apple-auth';
import { BaseCommand } from '../base-command';
import { LimrunSigningSecretStore, withAuthRetries } from './limrun-signing-store';
import {
  appleSessionFlags,
  appStoreConnectProviderId,
  withAppleSession,
  type AppleSessionContext,
} from './apple-session';

export function appleAction<F extends Interfaces.FlagInput>(input: {
  summary: string;
  description?: string;
  flags: F;
  selectTeam?: boolean;
  appStoreConnect?: boolean;
  run: (context: AppleSessionContext, flags: Interfaces.InferredFlags<F>) => Promise<unknown>;
}): typeof Command {
  return class extends BaseCommand {
    static summary = input.summary;
    static description =
      input.description ??
      'Signs in to Apple, or reuses a sign-in from the last 15 minutes. Results are JSON; private downloads require --output.';
    static flags = { ...BaseCommand.baseFlags, ...appleSessionFlags, ...input.flags };
    async run(): Promise<void> {
      const { flags } = await this.parse(this.constructor as typeof Command);
      this.setParsedFlags(flags);
      const result = await withAppleSession(
        async () =>
          (await this.withAuth(() => this.client.accessTokens.create({ scopes: ['applerelay:*:connect'] })))
            .token,
        withAuthRetries(
          () => new LimrunSigningSecretStore(this.client),
          (fn) => this.withAuth(fn),
        ),
        flags as Interfaces.InferredFlags<typeof appleSessionFlags>,
        async (context) => {
          if (input.appStoreConnect) {
            if (!context.team) throw new Error('App Store Connect actions need a selected team.');
            const providerId = await appStoreConnectProviderId(context.relay, context.team);
            await switchAppStoreConnectProvider({ relay: context.relay, providerId });
            context = { ...context, team: { ...context.team, providerId } };
          }
          return input.run(context, flags as Interfaces.InferredFlags<F>);
        },
        input.selectTeam,
      );
      this.outputJson(result ?? { ok: true });
    }
  };
}
