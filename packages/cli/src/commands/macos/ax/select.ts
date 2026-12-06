import { Flags } from '@oclif/core';
import { BaseCommand } from '../../../base-command';
import { describeAxResult } from '../../../lib/ax-result';
import { macosIdFlag } from '../../../lib/macos-ax';
import {
  macosSelectorFlags,
  macosSelectorFromFlags,
  missingSelectorMessage,
} from '../../../lib/macos-selector-flags';

export default class MacosAxSelect extends BaseCommand {
  static summary = 'Select or deselect a macOS element, such as a row or a tab';
  static description =
    'Find one element of the frontmost app by the fields of lim macos ax tree and select it, as a click on a table or outline row, a list item or a tab does, or deselect it with --deselect. Every selector flag given must match, and exactly one element must match them.';
  static examples = [
    '<%= config.bin %> macos ax select --type Row --ax-label-contains "Invoice"',
    '<%= config.bin %> macos ax select --deselect --type Row --ax-label-contains "Invoice"',
  ];

  static flags = {
    ...BaseCommand.baseFlags,
    id: macosIdFlag,
    deselect: Flags.boolean({ description: 'Deselect the element instead.', default: false }),
    ...macosSelectorFlags,
  };

  async run(): Promise<void> {
    const { flags } = await this.parse(MacosAxSelect);
    this.setParsedFlags(flags);
    const selector = macosSelectorFromFlags(flags);
    if (Object.keys(selector).length === 0) this.error(missingSelectorMessage);

    await this.withAuth(async () => {
      const { client } = await this.resolveMacosClient(flags.id);
      const result = await client.axSelect(selector, !flags.deselect);
      this.outputResult(result, describeAxResult(flags.deselect ? 'Deselected' : 'Selected', result));
    });
  }
}
