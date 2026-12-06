import { BaseCommand } from '../../../base-command';
import { describeAxResult } from '../../../lib/ax-result';
import { macosIdFlag } from '../../../lib/macos-ax';
import {
  macosSelectorFlags,
  macosSelectorFromFlags,
  missingSelectorMessage,
} from '../../../lib/macos-selector-flags';

export default class MacosAxCollapse extends BaseCommand {
  static summary = 'Collapse a macOS disclosure triangle, outline row or combo box';
  static description =
    'Find one element of the frontmost app by the fields of lim macos ax tree and collapse it: a disclosure triangle, an outline row such as a Finder folder in list view, or a combo box. Every selector flag given must match, and exactly one element must match them.';
  static examples = [
    '<%= config.bin %> macos ax collapse --type Row --ax-label "Documents"',
    '<%= config.bin %> macos ax collapse --type DisclosureTriangle --id <instance-ID> --json',
  ];

  static flags = {
    ...BaseCommand.baseFlags,
    id: macosIdFlag,
    ...macosSelectorFlags,
  };

  async run(): Promise<void> {
    const { flags } = await this.parse(MacosAxCollapse);
    this.setParsedFlags(flags);
    const selector = macosSelectorFromFlags(flags);
    if (Object.keys(selector).length === 0) this.error(missingSelectorMessage);

    await this.withAuth(async () => {
      const { client } = await this.resolveMacosClient(flags.id);
      const result = await client.axCollapse(selector);
      this.outputResult(result, describeAxResult('Collapsed', result));
    });
  }
}
