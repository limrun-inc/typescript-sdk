import { Flags } from '@oclif/core';
import { BaseCommand } from '../../../base-command';
import { getIosInstanceClient } from '../../../lib/instance-client-factory';
import {
  iosIdFlag,
  iosSelectorFlags,
  iosSelectorFromFlags,
  missingIosSelectorMessage,
} from '../../../lib/ios-selector-flags';

export default class IosAxWaitFor extends BaseCommand {
  static summary = 'Wait for an iOS element to appear or go away';
  static description =
    'Wait until an element on the current iOS screen matches the selector flags, and print the first match, or with --gone until none does. The command fails with code timeout when --timeout passes first. Unlike the other ax commands, several elements may match.';
  static examples = [
    '<%= config.bin %> ios ax wait-for --ax-label "Welcome" --timeout 20',
    '<%= config.bin %> ios ax wait-for --gone --type ActivityIndicator --timeout 60',
  ];

  static flags = {
    ...BaseCommand.baseFlags,
    id: iosIdFlag,
    gone: Flags.boolean({ description: 'Wait until no element matches instead.', default: false }),
    timeout: Flags.integer({
      description: 'Seconds to wait before failing, from 0 to 60.',
      min: 0,
      max: 60,
      default: 10,
    }),
    ...iosSelectorFlags,
  };

  async run(): Promise<void> {
    const { flags } = await this.parse(IosAxWaitFor);
    this.setParsedFlags(flags);
    const selector = iosSelectorFromFlags(flags);
    if (Object.keys(selector).length === 0) this.error(missingIosSelectorMessage);

    await this.withAuth(async () => {
      const { client, disconnect } = await getIosInstanceClient(
        this.client,
        this.resolveIosInstance(flags.id),
      );
      try {
        const element = await client.axWaitForElement(selector, {
          ...(flags.gone && { gone: true }),
          timeoutMs: flags.timeout * 1000,
        });
        this.outputResult(
          { element },
          element ? JSON.stringify(element, null, 2) : 'No element matches the selector.',
        );
      } finally {
        disconnect();
      }
    });
  }
}
