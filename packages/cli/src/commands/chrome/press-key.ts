import { Args, Flags } from '@oclif/core';
import type { ChromeModifier } from '@limrun/api/resources/chrome-instances-helpers';
import { BaseCommand } from '../../base-command';
import { desktopIdFlag } from '../../lib/desktop-platform';

export default class ChromePressKey extends BaseCommand {
  static summary = 'Press a key on a Chrome instance';
  static description =
    'Press one key, optionally with modifiers held. Keys: a letter or digit, enter, tab, space, backspace, forwarddelete, escape, up, down, left, right, home, end, pageup, pagedown, f1-f12. ' +
    'The meta modifier sends Control, which the browser takes its shortcuts with, as Command does on a Mac.';
  static examples = [
    '<%= config.bin %> chrome press-key enter',
    '<%= config.bin %> chrome press-key l --modifier control',
    '<%= config.bin %> chrome press-key t --modifier meta',
    '<%= config.bin %> chrome press-key tab --modifier control --modifier shift',
  ];

  static args = {
    key: Args.string({ description: 'Key to press', required: true }),
  };

  static flags = {
    ...BaseCommand.baseFlags,
    id: desktopIdFlag('chrome'),
    modifier: Flags.string({
      description: 'Modifier to hold, repeatable. meta sends Control.',
      options: ['shift', 'control', 'alt', 'meta'],
      multiple: true,
    }),
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(ChromePressKey);
    this.setParsedFlags(flags);
    await this.withAuth(async () => {
      const { id, client } = await this.resolveChromeClient(flags.id);
      const modifiers = (flags.modifier ?? []) as ChromeModifier[];
      await client.pressKey(args.key, modifiers);
      const chord = [...modifiers, args.key].join('+');
      this.outputResult({ ok: true, instanceId: id, key: args.key, modifiers }, `Pressed ${chord}`);
    });
  }
}
