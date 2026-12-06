import { Args } from '@oclif/core';
import type { MacosAxWindowState } from '@limrun/api';
import { BaseCommand } from '../../../base-command';
import { describeAxResult } from '../../../lib/ax-result';
import { macosAxWindowStates, macosIdFlag } from '../../../lib/macos-ax';
import {
  macosSelectorFlags,
  macosSelectorFromFlags,
  missingSelectorMessage,
} from '../../../lib/macos-selector-flags';

export default class MacosAxSetWindowState extends BaseCommand {
  static summary = 'Minimize a macOS window, make it full screen, or restore it';
  static description =
    'Find one window of the frontmost app by the fields of lim macos ax tree and set its state: minimized sends it to the Dock, fullScreen gives it its own space, and normal restores it from either. Every selector flag given must match, and exactly one element must match them.';
  static examples = [
    '<%= config.bin %> macos ax window-state fullScreen --type Window',
    '<%= config.bin %> macos ax window-state normal --type Window --title "Untitled"',
  ];

  static args = {
    state: Args.string({
      description: 'The state to set.',
      required: true,
      options: [...macosAxWindowStates],
    }),
  };

  static flags = {
    ...BaseCommand.baseFlags,
    id: macosIdFlag,
    ...macosSelectorFlags,
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(MacosAxSetWindowState);
    this.setParsedFlags(flags);
    const selector = macosSelectorFromFlags(flags);
    if (Object.keys(selector).length === 0) this.error(missingSelectorMessage);

    await this.withAuth(async () => {
      const { client } = await this.resolveMacosClient(flags.id);
      const result = await client.axSetWindowState(selector, args.state as MacosAxWindowState);
      this.outputResult(result, describeAxResult(`Set ${args.state} on`, result));
    });
  }
}
