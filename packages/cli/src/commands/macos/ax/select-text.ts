import { Args } from '@oclif/core';
import { BaseCommand } from '../../../base-command';
import { describeAxResult } from '../../../lib/ax-result';
import { macosIdFlag } from '../../../lib/macos-ax';
import { macosSelectorFlags, macosSelectorFromFlags } from '../../../lib/macos-selector-flags';

export default class MacosAxSelectText extends BaseCommand {
  static summary = "Select a range of a macOS element's text";
  static description =
    'Select text in a text field or text view by position, in UTF-16 code units as lim macos ax find-text reports them. A zero length places the insertion point there. Selector flags pick the element; without them it is the element with keyboard focus. Follow with lim macos ax replace-text or lim macos type to replace the selection.';
  static examples = [
    '<%= config.bin %> macos ax select-text 0 5',
    '<%= config.bin %> macos ax select-text 12 0 --ax-unique-id bodyText',
  ];

  static args = {
    location: Args.integer({ description: 'Where the range starts, from 0.', required: true, min: 0 }),
    length: Args.integer({ description: 'How many UTF-16 code units it spans.', required: true, min: 0 }),
  };

  static flags = {
    ...BaseCommand.baseFlags,
    id: macosIdFlag,
    ...macosSelectorFlags,
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(MacosAxSelectText);
    this.setParsedFlags(flags);
    const selector = macosSelectorFromFlags(flags);

    await this.withAuth(async () => {
      const { client } = await this.resolveMacosClient(flags.id);
      const result = await client.axSelectText(
        { location: args.location, length: args.length },
        Object.keys(selector).length ? selector : undefined,
      );
      this.outputResult(result, describeAxResult('Selected text in', result));
    });
  }
}
