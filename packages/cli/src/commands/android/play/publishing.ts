import { Flags } from '@oclif/core';
import { publishToPlaystore, enrollPlayAppSigning } from '@limrun/play-auth';
import { BaseCommand } from '../../../base-command';
import { playAccessToken, playSessionFlags } from '../../../lib/play-session';
import { savedGoogleAccessToken } from '../../../lib/google-auth';
import { LimrunSigningSecretStore } from '../../../lib/limrun-signing-store';
import { savePrivateFile } from '../../../lib/store-output';

// lim android play actions that call Google Play with the saved login.

class PublishPlay extends BaseCommand {
  static summary = 'Publish a signed AAB already in Limrun Asset Storage to Google Play';
  static description =
    'Requires an existing Play app and its registered upload key. Publishing replaces releases on the selected track. Production requires an explicit release status.';
  static flags = {
    ...BaseCommand.baseFlags,
    ...playSessionFlags,
    'asset-id': Flags.string({ description: 'Limrun asset ID.', exclusive: ['asset-name'] }),
    'asset-name': Flags.string({ description: 'Limrun asset name.', exclusive: ['asset-id'] }),
    'package-name': Flags.string({ description: 'Android application ID.', required: true }),
    track: Flags.string({ description: 'Play track ID.', default: 'internal' }),
    'release-status': Flags.string({
      description: 'draft saves without rollout; completed rolls out on the track.',
      options: ['draft', 'completed'],
    }),
    'organization-id': Flags.string({
      description: 'Limrun organization ID when different from the API key default.',
    }),
    'registry-endpoint': Flags.string({
      description: 'Limrun registry endpoint.',
      env: 'LIM_REGISTRY_ENDPOINT',
      default: 'https://registry.limrun.com',
    }),
  };
  async run(): Promise<void> {
    const { flags } = await this.parse(PublishPlay);
    this.setParsedFlags(flags);
    if (!flags['asset-id'] && !flags['asset-name']) this.error('Provide --asset-id or --asset-name.');
    if (flags.track === 'production' && !flags['release-status'])
      this.error('Production publishing requires --release-status.');
    const accessToken = await this.withAuth(() => playAccessToken(this.client, flags));
    const result = await this.withAuth(() =>
      publishToPlaystore({
        registryApiUrl: flags['registry-endpoint'],
        token: this.client.apiKey ?? undefined,
        organizationId: flags['organization-id'],
        accessToken,
        assetId: flags['asset-id'],
        assetName: flags['asset-name'],
        packageName: flags['package-name'],
        track: flags.track,
        releaseStatus: flags['release-status'] as 'draft' | 'completed' | undefined,
      }),
    );
    this.outputJson(result);
  }
}

class EnrollPlaySigning extends BaseCommand {
  static summary = 'Enroll a new Play app in Google-managed distribution signing';
  static description =
    'Experimental: requires a Google-approved Console OAuth scope. Create the app in Play Console first, then use its numeric app ID, not the package name. Does not generate the upload key or publish a release.';
  static flags = {
    ...BaseCommand.baseFlags,
    ...playSessionFlags,
    'developer-id': Flags.string({ description: 'Numeric Play developer account ID.', required: true }),
    'app-id': Flags.string({ description: 'Numeric Play app ID.', required: true }),
  };
  async run(): Promise<void> {
    const { flags } = await this.parse(EnrollPlaySigning);
    this.setParsedFlags(flags);
    await enrollPlayAppSigning({
      accessToken: await this.withAuth(() => playAccessToken(this.client, flags)),
      developerId: flags['developer-id'],
      appId: flags['app-id'],
    });
    this.outputJson({ ok: true, developerId: flags['developer-id'], appId: flags['app-id'] });
  }
}

class RefreshPlayAuth extends BaseCommand {
  static summary = 'Refresh the saved Play login and write its access token to a private file';
  static description =
    'Builds and Play actions refresh automatically. Use this command when another local tool needs a short-lived access token. The refresh token stays in Limrun secret storage.';
  static flags = {
    ...BaseCommand.baseFlags,
    output: Flags.string({ description: 'Destination token file. Must not exist.', required: true }),
    'secret-name': playSessionFlags['secret-name'],
  };
  async run(): Promise<void> {
    const { flags } = await this.parse(RefreshPlayAuth);
    this.setParsedFlags(flags);
    this.outputJson(
      await savePrivateFile(flags.output, async () => {
        const token = await this.withAuth(() =>
          savedGoogleAccessToken(new LimrunSigningSecretStore(this.client), fetch, flags['secret-name']),
        );
        if (!token) throw new Error('Run lim android play auth first.');
        return token + '\n';
      }),
    );
  }
}

export const COMMANDS = {
  'android:play:publish': PublishPlay,
  'android:play:enroll-signing': EnrollPlaySigning,
  'android:play:refresh-auth': RefreshPlayAuth,
};
