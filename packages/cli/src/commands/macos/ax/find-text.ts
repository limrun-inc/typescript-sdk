import { Args, Flags } from '@oclif/core';
import { BaseCommand } from '../../../base-command';
import { macosIdFlag } from '../../../lib/macos-ax';
import { macosSelectorFlags, macosSelectorFromFlags } from '../../../lib/macos-selector-flags';

export default class MacosAxFindText extends BaseCommand {
  static summary = "Find text in a macOS element's value";
  static description =
    "List every occurrence, up to 100, of the text in a text field or text view's value: its location and length in UTF-16 code units, which lim macos ax select-text takes, and its frame in screenshot pixels when the app reports one. Selector flags pick the element; without them it is the element with keyboard focus.";
  static examples = [
    '<%= config.bin %> macos ax find-text "invoice"',
    '<%= config.bin %> macos ax find-text "TODO" --ignore-case --ax-unique-id bodyText --json',
  ];

  static args = {
    text: Args.string({ description: 'The text to find.', required: true }),
  };

  static flags = {
    ...BaseCommand.baseFlags,
    id: macosIdFlag,
    'ignore-case': Flags.boolean({ description: 'Match regardless of case.', default: false }),
    ...macosSelectorFlags,
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(MacosAxFindText);
    this.setParsedFlags(flags);
    const selector = macosSelectorFromFlags(flags);

    await this.withAuth(async () => {
      const { client } = await this.resolveMacosClient(flags.id);
      const ranges = await client.axFindText(args.text, {
        ...(Object.keys(selector).length && { selector }),
        ...(flags['ignore-case'] && { ignoreCase: true }),
      });
      const lines = ranges.map(({ location, length, frame }) => {
        const at =
          frame ?
            ` at ${Math.round(frame.x)},${Math.round(frame.y)} ${Math.round(frame.width)}x${Math.round(
              frame.height,
            )}`
          : '';
        return `${location} ${length}${at}`;
      });
      this.outputResult(
        { ranges },
        ranges.length ? `location length\n${lines.join('\n')}` : `"${args.text}" not found.`,
      );
    });
  }
}
