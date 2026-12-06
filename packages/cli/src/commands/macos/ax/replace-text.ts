import { Args } from '@oclif/core';
import { BaseCommand } from '../../../base-command';
import { describeAxResult } from '../../../lib/ax-result';
import { macosIdFlag } from '../../../lib/macos-ax';
import { macosSelectorFlags, macosSelectorFromFlags } from '../../../lib/macos-selector-flags';

export default class MacosAxReplaceText extends BaseCommand {
  static summary = "Replace a macOS element's selected text";
  static description =
    'Replace the selected text of a text field or text view, or insert at its insertion point, through the accessibility API without key events. Select the text first with lim macos ax select-text. Selector flags pick the element; without them it is the element with keyboard focus. Use lim macos ax set-value to replace the whole value.';
  static examples = [
    '<%= config.bin %> macos ax replace-text "Dear Ana,"',
    '<%= config.bin %> macos ax replace-text "fixed" --ax-unique-id bodyText --json',
  ];

  static args = {
    text: Args.string({ description: 'The replacement text.', required: true }),
  };

  static flags = {
    ...BaseCommand.baseFlags,
    id: macosIdFlag,
    ...macosSelectorFlags,
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(MacosAxReplaceText);
    this.setParsedFlags(flags);
    const selector = macosSelectorFromFlags(flags);

    await this.withAuth(async () => {
      const { client } = await this.resolveMacosClient(flags.id);
      const result = await client.axReplaceText(
        args.text,
        Object.keys(selector).length ? selector : undefined,
      );
      this.outputResult(result, describeAxResult('Replaced the selected text in', result));
    });
  }
}
