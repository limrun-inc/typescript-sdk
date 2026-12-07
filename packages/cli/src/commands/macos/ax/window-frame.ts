import { Args } from '@oclif/core';
import type { MacosAxFrame } from '@limrun/api';
import { BaseCommand } from '../../../base-command';
import { describeAxResult } from '../../../lib/ax-result';
import { macosIdFlag } from '../../../lib/macos-ax';
import {
  macosSelectorFlags,
  macosSelectorFromFlags,
  missingSelectorMessage,
} from '../../../lib/macos-selector-flags';

export default class MacosAxWindowFrame extends BaseCommand {
  static summary = 'Move and resize a macOS window';
  static description =
    'Find one window of the frontmost app by the fields of lim macos ax tree and set its position and size, in pixels of lim macos screenshot from the top-left corner. Every selector flag given must match, and exactly one element must match them.';
  static examples = [
    '<%= config.bin %> macos ax window-frame 0,25,1280,775 --type Window',
    '<%= config.bin %> macos ax window-frame 100,100,800,600 --type Window --title "Untitled"',
  ];

  static args = {
    frame: Args.string({ description: 'The frame, as "x,y,width,height".', required: true }),
  };

  static flags = {
    ...BaseCommand.baseFlags,
    id: macosIdFlag,
    ...macosSelectorFlags,
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(MacosAxWindowFrame);
    this.setParsedFlags(flags);
    const frame = parseFrame(args.frame);
    if (!frame)
      this.error('The frame must be "x,y,width,height" with a positive width and height, e.g. 0,25,1280,775');
    const selector = macosSelectorFromFlags(flags);
    if (Object.keys(selector).length === 0) this.error(missingSelectorMessage);

    await this.withAuth(async () => {
      const { client } = await this.resolveMacosClient(flags.id);
      const result = await client.axSetFrame(selector, frame);
      this.outputResult(result, describeAxResult('Moved', result));
    });
  }
}

/** Parses "x,y,width,height"; undefined unless all four are numbers and the size is positive. */
export function parseFrame(value: string): MacosAxFrame | undefined {
  const parts = value.split(',').map((part) => part.trim());
  // Number('') is 0, so an empty component would pass as a number.
  const numbers = parts.map((part) => (part === '' ? NaN : Number(part)));
  if (numbers.length !== 4 || numbers.some((n) => !Number.isFinite(n))) return undefined;
  const [x, y, width, height] = numbers as [number, number, number, number];
  if (width <= 0 || height <= 0) return undefined;
  return { x, y, width, height };
}
