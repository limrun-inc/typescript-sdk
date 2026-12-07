import { Flags } from '@oclif/core';
import { BaseCommand } from '../../../base-command';
import { macosIdFlag } from '../../../lib/macos-ax';
import {
  macosSelectorFlags,
  macosSelectorFromFlags,
  missingSelectorMessage,
} from '../../../lib/macos-selector-flags';

export default class MacosAxWaitFor extends BaseCommand {
  static summary = 'Wait for a macOS element to appear or go away';
  static description =
    'Wait until an element of the frontmost app matches the selector flags, and print the first match, or with --gone until none does. The instance checks every 250 ms and the command fails with code timeout when --timeout passes first. Unlike the other ax commands, several elements may match.';
  static examples = [
    '<%= config.bin %> macos ax wait-for --type Sheet --timeout 20',
    '<%= config.bin %> macos ax wait-for --gone --ax-label-contains "Downloading" --timeout 60',
  ];

  static flags = {
    ...BaseCommand.baseFlags,
    id: macosIdFlag,
    gone: Flags.boolean({ description: 'Wait until no element matches instead.', default: false }),
    timeout: Flags.integer({
      description: 'Seconds to wait before failing, from 0 to 60.',
      min: 0,
      max: 60,
      default: 10,
    }),
    ...macosSelectorFlags,
  };

  async run(): Promise<void> {
    const { flags } = await this.parse(MacosAxWaitFor);
    this.setParsedFlags(flags);
    const selector = macosSelectorFromFlags(flags);
    if (Object.keys(selector).length === 0) this.error(missingSelectorMessage);

    await this.withAuth(async () => {
      const { client } = await this.resolveMacosClient(flags.id);
      const element = await client.axWaitForElement(selector, {
        ...(flags.gone && { gone: true }),
        timeoutMs: flags.timeout * 1000,
      });
      this.outputResult(
        { element },
        element ? JSON.stringify(element, null, 2) : 'No element matches the selector.',
      );
    });
  }
}
