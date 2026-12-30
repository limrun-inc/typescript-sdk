import { Args, Flags } from '@oclif/core';
import { BaseCommand } from '../../base-command';
import { desktopIdFlag } from '../../lib/desktop-platform';

export default class ChromeType extends BaseCommand {
  static summary = 'Type text on a Chrome instance';
  static description =
    'Type text into whatever has keyboard focus, with key presses on the US layout. Text with a character that ' +
    'layout cannot type is refused whole. Click the field first with lim chrome tap.';
  static examples = [
    '<%= config.bin %> chrome type "hello world"',
    '<%= config.bin %> chrome type "limrun" --enter',
  ];

  static args = {
    text: Args.string({ description: 'Text to type', required: true }),
  };

  static flags = {
    ...BaseCommand.baseFlags,
    id: desktopIdFlag('chrome'),
    enter: Flags.boolean({ description: 'Press Enter after the text.', default: false }),
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(ChromeType);
    this.setParsedFlags(flags);
    await this.withAuth(async () => {
      const { id, client } = await this.resolveChromeClient(flags.id);
      await client.typeText(args.text);
      if (flags.enter) await client.pressKey('enter');
      this.outputResult(
        { ok: true, instanceId: id, characters: args.text.length, enter: flags.enter },
        `Typed ${args.text.length} characters`,
      );
    });
  }
}
