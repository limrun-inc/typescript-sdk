import { Args, Flags } from '@oclif/core';
import type { WindowsModifier } from '@limrun/api/resources/windows-instances-helpers';
import { BaseCommand } from '../../base-command';

export default class WindowsPressKey extends BaseCommand {
  static summary = 'Press a key on a Windows instance';
  static description =
    'Press one key, optionally with modifiers held. Keys: a letter or digit, enter, tab, space, backspace, forwarddelete, escape, up, down, left, right, home, end, pageup, pagedown, f1-f12. ' +
    'The meta modifier is the Windows key, except with C, V, X, A or Z, where it sends Control, as Command does on a Mac.';
  static examples = [
    '<%= config.bin %> windows press-key enter',
    '<%= config.bin %> windows press-key r --modifier meta',
    '<%= config.bin %> windows press-key f4 --modifier alt',
    '<%= config.bin %> windows press-key escape --modifier control --modifier shift',
  ];

  static args = {
    key: Args.string({ description: 'Key to press', required: true }),
  };

  static flags = {
    ...BaseCommand.baseFlags,
    id: Flags.string({ description: 'Windows instance ID. Defaults to the last created Windows instance.' }),
    modifier: Flags.string({
      description: 'Modifier to hold, repeatable. meta is the Windows key.',
      options: ['shift', 'control', 'alt', 'meta'],
      multiple: true,
    }),
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(WindowsPressKey);
    this.setParsedFlags(flags);
    await this.withAuth(async () => {
      const { id, client } = await this.resolveWindowsClient(flags.id);
      const modifiers = (flags.modifier ?? []) as WindowsModifier[];
      await client.pressKey(args.key, modifiers);
      const chord = [...modifiers, args.key].join('+');
      this.outputResult({ ok: true, instanceId: id, key: args.key, modifiers }, `Pressed ${chord}`);
    });
  }
}
