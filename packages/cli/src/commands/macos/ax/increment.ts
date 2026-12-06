import { Flags } from '@oclif/core';
import { BaseCommand } from '../../../base-command';
import {
  macosSelectorFlags,
  macosSelectorFromFlags,
  missingSelectorMessage,
} from '../../../lib/macos-selector-flags';

export default class MacosAxIncrement extends BaseCommand {
  static summary = 'Increment a macOS slider or stepper by accessibility selector';
  static description =
    'Find one element of the frontmost app by the fields of lim macos ax tree and perform its accessibility increment action, one step. Same as `lim macos ax action increment`. Every selector flag given must match, and exactly one element must match them.';
  static examples = [
    '<%= config.bin %> macos ax increment --ax-label "Volume"',
    '<%= config.bin %> macos ax increment --type Slider --id <instance-ID> --json',
  ];

  static flags = {
    ...BaseCommand.baseFlags,
    id: Flags.string({ description: 'macOS instance ID. Defaults to the last created macOS instance.' }),
    ...macosSelectorFlags,
  };

  async run(): Promise<void> {
    const { flags } = await this.parse(MacosAxIncrement);
    this.setParsedFlags(flags);
    const selector = macosSelectorFromFlags(flags);
    if (Object.keys(selector).length === 0) this.error(missingSelectorMessage);

    await this.withAuth(async () => {
      const { client } = await this.resolveMacosClient(flags.id);
      const result = await client.incrementElement(selector);
      this.outputResult(result, 'Element incremented');
    });
  }
}
