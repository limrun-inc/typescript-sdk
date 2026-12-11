import { Args } from '@oclif/core';
import { BaseCommand } from '../../../base-command';
import { describeAxResult } from '../../../lib/ax-result';
import { desktopIdFlag } from '../../../lib/desktop-platform';
import {
  desktopSelectorFlags,
  missingSelectorMessage,
  selectorFromFlags,
} from '../../../lib/desktop-selector-flags';

export default class MacosAxCustomAction extends BaseCommand {
  static summary = "Perform an app's own accessibility action on a macOS element";
  static description =
    "Find one element of the frontmost app by the fields of lim macos ax tree and perform an action the app defines for it, such as a mail row's Archive. The element's `actions` lists them by name beside the standard ones. Every selector flag given must match, and exactly one element must match them.";
  static examples = [
    '<%= config.bin %> macos ax custom-action Archive --type Row --ax-label-contains "Invoice"',
    '<%= config.bin %> macos ax custom-action "Remove from toolbar" --ax-label "Share" --json',
  ];

  static args = {
    name: Args.string({
      description: 'The action name, as the element tree lists it in `actions`.',
      required: true,
    }),
  };

  static flags = {
    ...BaseCommand.baseFlags,
    id: desktopIdFlag('macos'),
    ...desktopSelectorFlags('macos'),
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(MacosAxCustomAction);
    this.setParsedFlags(flags);
    const selector = selectorFromFlags('macos', flags);
    if (Object.keys(selector).length === 0) this.error(missingSelectorMessage('macos'));

    await this.withAuth(async () => {
      const { client } = await this.resolveMacosClient(flags.id);
      const result = await client.axCustom(selector, args.name);
      this.outputResult(result, describeAxResult(`Performed ${args.name} on`, result));
    });
  }
}
