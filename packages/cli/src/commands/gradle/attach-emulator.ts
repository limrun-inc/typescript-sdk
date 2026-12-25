import { Args, Flags } from '@oclif/core';
import type { GradleClient } from '@limrun/api';
import { BaseCommand } from '../../base-command';
import { registerCreatedInstance } from '../../lib/config';

export default class GradleAttachEmulator extends BaseCommand {
  static summary = 'Attach an Android emulator and auto-install Gradle builds';
  static description =
    'Installs the latest retained APK and future APK builds on the emulator. Install failures are warnings; builds and artifact uploads continue.';
  static args = {
    emulatorId: Args.string({
      description: 'Android instance ID. Defaults to the last used emulator.',
      required: false,
    }),
  };
  static flags = {
    ...BaseCommand.baseFlags,
    create: Flags.boolean({ hidden: true, default: false, allowNo: true }),
    id: Flags.string({ description: 'Gradle instance ID. Defaults to the last used Gradle sandbox.' }),
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(GradleAttachEmulator);
    this.setParsedFlags(flags);
    await this.withAuth(async () => {
      // The emulator is settled before the sandbox is resolved, so a 404 is blamed on the right one.
      const emulator = this.resolveAndroidInstance(args.emulatorId);
      let attachment: Parameters<GradleClient['attachEmulator']>[0];
      if (emulator.apiUrl && emulator.token) {
        attachment = { apiUrl: emulator.apiUrl, token: emulator.token };
      } else {
        const instance = await this.client.androidInstances.get(emulator.id);
        registerCreatedInstance(instance);
        attachment = instance;
      }
      const target = this.resolveGradleTarget(flags.id);
      const client = await this.resolveGradleClient(target);
      const result = await client.attachEmulator(attachment);
      if (flags.json) this.outputJson(result);
      else {
        this.output(`Attached ${emulator.id} to ${target.id}.`);
        if (result.installError) this.warn(result.installError);
        else if (result.installedLastBuild) this.output('Installed the latest APK.');
      }
    });
  }
}
