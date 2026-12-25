import { Flags } from '@oclif/core';
import { generateAndroidUploadKeystore } from '@limrun/play-auth';
import { BaseCommand } from '../../../base-command';
import {
  ANDROID_SIGNING_KEY_TYPE,
  androidUploadKeySecretName,
  LimrunSigningSecretStore,
} from '../../../lib/limrun-signing-store';
import { resolve } from 'node:path';
import { savePrivateFiles } from '../../../lib/store-output';

// lim android play actions for the upload key in secret storage.

class GeneratePlayKeystore extends BaseCommand {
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
      // create keeps an existing key, including one another build is still saving.
      const { created } = await store.create(
        ANDROID_SIGNING_KEY_TYPE,
        name,
        await generateAndroidUploadKeystore(applicationId),
      );
      if (!created) {
        this.error(`An upload key already exists for ${applicationId}. Use export-keystore to reuse it.`);
      }
      this.outputJson({ applicationId, secret: name });
    });
  }
}

class ExportPlayKeystore extends BaseCommand {
  static summary = 'Export the saved upload keystore and its signing credentials to files';
  static description =
    'Reads the secret <application-id>/ANDROID_UPLOAD_KEY, which generate-keystore and gradle build --sign create. Requires secret read permission.';
  static flags = {
    ...BaseCommand.baseFlags,
    'application-id': Flags.string({ description: 'Android application ID.', required: true }),
    output: Flags.string({ description: 'Destination PKCS12 keystore. Must not exist.', required: true }),
    'credentials-output': Flags.string({
      description: 'Destination JSON containing keystorePassword, keyAlias, and keyPassword. Must not exist.',
      required: true,
    }),
  };
  async run(): Promise<void> {
    const { flags } = await this.parse(ExportPlayKeystore);
    this.setParsedFlags(flags);
    const secret = await this.withAuth(() =>
      new LimrunSigningSecretStore(this.client).get(
        ANDROID_SIGNING_KEY_TYPE,
        androidUploadKeySecretName(flags['application-id']),
      ),
    );
    if (!secret?.data['keystoreBase64']) this.error('No upload keystore was found for this application.');
    const { keystoreBase64, keystorePassword, keyAlias, keyPassword } = secret.data;
    await savePrivateFiles([flags.output, flags['credentials-output']], async () => [
      Buffer.from(keystoreBase64, 'base64'),
      JSON.stringify({ keystorePassword, keyAlias, keyPassword }, null, 2) + '\n',
    ]);
    this.outputJson({ output: resolve(flags.output), credentialsOutput: flags['credentials-output'] });
  }
}

export const COMMANDS = {
  'android:play:generate-keystore': GeneratePlayKeystore,
  'android:play:export-keystore': ExportPlayKeystore,
};
