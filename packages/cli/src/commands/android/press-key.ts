import { Args, Flags } from '@oclif/core';
import { BaseCommand } from '../../base-command';
import {
  getAndroidInstanceClient,
  ensureDaemonSession,
  sendSessionCommand,
} from '../../lib/instance-client-factory';

export default class AndroidPressKey extends BaseCommand {
  static summary = 'Press a key on a running Android instance';
  static description =
    'Send a keyboard key press to the focused app or text field on a running Android instance. You can repeat `--modifier` to provide modifier keys when supported.';
  static examples = [
    '<%= config.bin %> android press-key enter',
    '<%= config.bin %> android press-key tab --id <instance-ID>',
  ];

  static args = {
    key: Args.string({
      description: 'Key to press (e.g. enter, backspace, left, back, a, 4, @, f1)',
      required: true,
    }),
  };

  static flags = {
    ...BaseCommand.baseFlags,
    id: Flags.string({
      description: 'Android instance ID to target. Defaults to the last created Android instance.',
    }),
    modifier: Flags.string({
      description:
        'Modifier key to hold during the press, such as shift, command, control, or alt. Repeat for multiple modifiers.',
      multiple: true,
    }),
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(AndroidPressKey);
    this.setParsedFlags(flags);

    await this.withAuth(async () => {
      const resolvedInstance = this.resolveAndroidInstance(flags.id);
      const id = resolvedInstance.id;
      if (false) {
        this.error('android press-key only supports Android instances');
      }

      if (await ensureDaemonSession(resolvedInstance)) {
        await sendSessionCommand(id, 'press-key', [args.key, flags.modifier]);
      } else {
        const { client, disconnect } = await getAndroidInstanceClient(this.client, resolvedInstance);
        try {
          await client.pressKey(args.key, flags.modifier);
        } finally {
          disconnect();
        }
      }
      this.outputResult(
        { ok: true, instanceId: resolvedInstance.id, key: args.key, modifiers: flags.modifier ?? [] },
        `Pressed key: ${args.key}`,
      );
    });
  }
}
