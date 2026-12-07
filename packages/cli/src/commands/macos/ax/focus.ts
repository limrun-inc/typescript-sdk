import { BaseCommand } from '../../../base-command';
import { describeAxResult } from '../../../lib/ax-result';
import { macosIdFlag } from '../../../lib/macos-ax';
import {
  macosSelectorFlags,
  macosSelectorFromFlags,
  missingSelectorMessage,
} from '../../../lib/macos-selector-flags';

export default class MacosAxFocus extends BaseCommand {
  static summary = 'Give a macOS element keyboard focus';
  static description =
    'Find one element of the frontmost app by the fields of lim macos ax tree and give it keyboard focus, so lim macos type goes to it. Every selector flag given must match, and exactly one element must match them.';
  static examples = [
    '<%= config.bin %> macos ax focus --ax-unique-id emailField',
    '<%= config.bin %> macos ax focus --type TextField --ax-label "Search" --json',
  ];

  static flags = {
    ...BaseCommand.baseFlags,
    id: macosIdFlag,
    ...macosSelectorFlags,
  };

  async run(): Promise<void> {
    const { flags } = await this.parse(MacosAxFocus);
    this.setParsedFlags(flags);
    const selector = macosSelectorFromFlags(flags);
    if (Object.keys(selector).length === 0) this.error(missingSelectorMessage);

    await this.withAuth(async () => {
      const { client } = await this.resolveMacosClient(flags.id);
      const result = await client.axFocus(selector);
      this.outputResult(result, describeAxResult('Focused', result));
    });
  }
}
