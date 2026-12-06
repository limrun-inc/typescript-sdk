import { Flags } from '@oclif/core';
import type { MacosTapElementActivation } from '@limrun/api';
import { BaseCommand } from '../../base-command';
import {
  macosSelectorFlags,
  macosSelectorFromFlags,
  missingSelectorMessage,
} from '../../lib/macos-selector-flags';

export default class MacosTapElement extends BaseCommand {
  static summary = 'Click a macOS element by accessibility selector';
  static description =
    'Find one element of the frontmost app by the fields of lim macos element-tree and click it. Every selector flag given must match, and exactly one element must match them.';
  static examples = [
    '<%= config.bin %> macos tap-element --ax-label "Save"',
    '<%= config.bin %> macos tap-element --ax-unique-id saveButton --id <instance-ID>',
    '<%= config.bin %> macos tap-element --type Button --title "Continue" --activate ax',
  ];

  static flags = {
    ...BaseCommand.baseFlags,
    id: Flags.string({ description: 'macOS instance ID. Defaults to the last created macOS instance.' }),
    ...macosSelectorFlags,
    activate: Flags.string({
      description:
        'How to activate the element: `click` (default) scrolls it into view and clicks its center with the mouse; `ax` performs an accessibility press without moving the mouse.',
      options: ['click', 'ax'],
    }),
  };

  async run(): Promise<void> {
    const { flags } = await this.parse(MacosTapElement);
    this.setParsedFlags(flags);
    const selector = macosSelectorFromFlags(flags);
    if (Object.keys(selector).length === 0) this.error(missingSelectorMessage);

    await this.withAuth(async () => {
      const { client } = await this.resolveMacosClient(flags.id);
      const result = await client.tapElement(
        selector,
        flags.activate ? { activate: flags.activate as MacosTapElementActivation } : undefined,
      );
      this.outputResult(result, 'Element tapped');
    });
  }
}
