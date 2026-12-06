import { Args } from '@oclif/core';
import type { MacosAxStandardAction } from '@limrun/api';
import { BaseCommand } from '../../../base-command';
import { describeAxResult } from '../../../lib/ax-result';
import { macosAxStandardActions, macosIdFlag } from '../../../lib/macos-ax';
import {
  macosSelectorFlags,
  macosSelectorFromFlags,
  missingSelectorMessage,
} from '../../../lib/macos-selector-flags';

export default class MacosAxAction extends BaseCommand {
  static summary = "Perform one of Apple's standard accessibility actions on a macOS element";
  static description =
    "Find one element of the frontmost app by the fields of lim macos ax tree and perform an accessibility action on it, without moving the mouse. The element's `actions` lists the ones it supports: press clicks it, confirm and cancel act as Return and Escape, raise brings a window to the front, showMenu opens its context menu, pick chooses a menu option, scrollToVisible scrolls it on screen, and showAlternateUI and showDefaultUI show and hide controls an app reveals on hover. Every selector flag given must match, and exactly one element must match them.";
  static examples = [
    '<%= config.bin %> macos ax action press --ax-label "Save"',
    '<%= config.bin %> macos ax action showMenu --type Row --ax-label-contains "Invoice"',
    '<%= config.bin %> macos ax action raise --type Window --title "Untitled" --json',
  ];

  static args = {
    action: Args.string({
      description: 'The action, as the element tree lists it in `actions`.',
      required: true,
      options: [...macosAxStandardActions],
    }),
  };

  static flags = {
    ...BaseCommand.baseFlags,
    id: macosIdFlag,
    ...macosSelectorFlags,
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(MacosAxAction);
    this.setParsedFlags(flags);
    const selector = macosSelectorFromFlags(flags);
    if (Object.keys(selector).length === 0) this.error(missingSelectorMessage);

    await this.withAuth(async () => {
      const { client } = await this.resolveMacosClient(flags.id);
      const result = await client.axAction(selector, args.action as MacosAxStandardAction);
      this.outputResult(result, describeAxResult(`Performed ${args.action} on`, result));
    });
  }
}
