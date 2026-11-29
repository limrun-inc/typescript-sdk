import { Flags } from '@oclif/core';
import { generateAndroidUploadKeystore } from '@limrun/play-auth';
import { BaseCommand } from '../../../base-command';
import {
  ANDROID_SIGNING_KEY_TYPE,
  androidUploadKeySecretName,
  LimrunSigningSecretStore,
} from '../../../lib/limrun-signing-store';

export default class GeneratePlayKeystore extends BaseCommand {
  static summary = "Generate an Android upload key in your organization's Limrun secrets";
  static description =
    'Saves the key as the secret <application-id>/ANDROID_UPLOAD_KEY, the key gradle build --sign uses. Refuses to replace an existing key. This does not register the key with Google; export it to enroll in Play App Signing.';
  static flags = {
    ...BaseCommand.baseFlags,
    'application-id': Flags.string({ description: 'Android application ID.', required: true }),
  };
  async run(): Promise<void> {
    const { flags } = await this.parse(GeneratePlayKeystore);
    this.setParsedFlags(flags);
    const applicationId = flags['application-id'];
    const name = androidUploadKeySecretName(applicationId);
    await this.withAuth(async () => {
      const store = new LimrunSigningSecretStore(this.client);
      if (await store.find(name)) {
        this.error(`An upload key already exists for ${applicationId}. Use export-keystore to reuse it.`);
      }
      const { created } = await store.create(
        ANDROID_SIGNING_KEY_TYPE,
        name,
        await generateAndroidUploadKeystore(applicationId),
      );
      if (!created) this.error(`Another client saved an upload key for ${applicationId} first.`);
      this.outputJson({ applicationId, secret: name });
    });
  }
}
