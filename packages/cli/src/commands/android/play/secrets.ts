import { Flags } from '@oclif/core';
import { BaseCommand } from '../../../base-command';
import { playStoreSecrets, renderStoreSecretReport } from '../../../lib/store-secrets';

export default class PlaySecrets extends BaseCommand {
  static summary = 'List the Google Play credentials and upload keys saved in Limrun secret storage';
  static description =
    'Shows Google Play sign-ins, service accounts and Android upload keys from their metadata, how builds use each, and what is missing with the command that saves it. Never reads a value.';
  static examples = [
    '<%= config.bin %> android play secrets',
    '<%= config.bin %> android play secrets --application-id com.example.app --json',
  ];
  static flags = {
    ...BaseCommand.readOnlyFlags,
    'application-id': Flags.string({
      description: 'Only the upload key for this Android application ID. Play credentials serve every app.',
    }),
  };
  async run(): Promise<void> {
    const { flags } = await this.parse(PlaySecrets);
    this.setParsedFlags(flags);
    await this.withAuth(async () => {
      const report = await playStoreSecrets(this.client, { applicationId: flags['application-id'] });
      this.outputResult(report, renderStoreSecretReport(report));
    });
  }
}
