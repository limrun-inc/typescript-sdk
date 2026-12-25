import { Flags } from '@oclif/core';
import { BaseCommand } from '../../../base-command';
import { appleStoreSecrets, renderStoreSecretReport } from '../../../lib/store-secrets';

export default class AppleSecrets extends BaseCommand {
  static summary = 'List the Apple credentials saved in Limrun secret storage';
  static description =
    'Shows App Store Connect keys, signing certificates and provisioning profiles from their metadata, how builds use each, and what is missing with the command that saves it. Never reads a value or signs in to Apple.';
  static examples = [
    '<%= config.bin %> ios apple secrets',
    '<%= config.bin %> ios apple secrets --team-id VMBY3VYW4U --bundle-id com.example.app --json',
  ];
  static flags = {
    ...BaseCommand.readOnlyFlags,
    'team-id': Flags.string({ description: 'Only credentials for this Apple Developer team.' }),
    'bundle-id': Flags.string({
      description:
        'Only provisioning profiles that cover this bundle ID. Keys and certificates serve every app.',
    }),
  };
  async run(): Promise<void> {
    const { flags } = await this.parse(AppleSecrets);
    this.setParsedFlags(flags);
    await this.withAuth(async () => {
      const report = await appleStoreSecrets(this.client, {
        teamId: flags['team-id'],
        bundleId: flags['bundle-id'],
      });
      this.outputResult(report, renderStoreSecretReport(report));
    });
  }
}
