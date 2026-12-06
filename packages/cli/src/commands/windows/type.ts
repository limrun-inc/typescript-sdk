import { Args, Flags } from '@oclif/core';
import { BaseCommand } from '../../base-command';

export default class WindowsType extends BaseCommand {
  static summary = 'Type text on a Windows instance';
  static description =
    'Type text into whatever has keyboard focus, with key presses on the US layout. Text with a character that ' +
    'layout cannot type is refused whole. Click the field first with lim windows tap.';
  static examples = [
    '<%= config.bin %> windows type "hello world"',
    '<%= config.bin %> windows type "notepad" --enter',
  ];

  static args = {
    text: Args.string({ description: 'Text to type', required: true }),
  };

  static flags = {
    ...BaseCommand.baseFlags,
    id: Flags.string({ description: 'Windows instance ID. Defaults to the last created Windows instance.' }),
    enter: Flags.boolean({ description: 'Press Enter after the text.', default: false }),
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(WindowsType);
    this.setParsedFlags(flags);
    await this.withAuth(async () => {
      const { id, client } = await this.resolveWindowsClient(flags.id);
      await client.typeText(args.text);
      if (flags.enter) await client.pressKey('enter');
      this.outputResult(
        { ok: true, instanceId: id, characters: args.text.length, enter: flags.enter },
        `Typed ${args.text.length} characters`,
      );
    });
  }
}
