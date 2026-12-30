import { BaseCommand } from '../../../base-command';
import { getIosInstanceClient } from '../../../lib/instance-client-factory';
import {
  iosIdFlag,
  iosSelectorFlags,
  iosSelectorFromFlags,
  missingIosSelectorMessage,
} from '../../../lib/ios-selector-flags';

export default class IosAxDecrement extends BaseCommand {
  static summary = 'Decrement an iOS slider or stepper by accessibility selector';
  static description =
    'Find one element on the current iOS screen by the fields of lim ios ax tree and perform its accessibility decrement action, one step. Same as `lim ios ax action decrement`, which reports the whole element. Every selector flag given must match, and exactly one element must match them.';
  static examples = [
    '<%= config.bin %> ios ax decrement --ax-label "Volume"',
    '<%= config.bin %> ios ax decrement --type Slider --id <instance-ID> --json',
  ];

  static flags = {
    ...BaseCommand.baseFlags,
    id: iosIdFlag,
    ...iosSelectorFlags,
  };

  async run(): Promise<void> {
    const { flags } = await this.parse(IosAxDecrement);
    this.setParsedFlags(flags);
    const selector = iosSelectorFromFlags(flags);
    if (Object.keys(selector).length === 0) this.error(missingIosSelectorMessage);

    await this.withAuth(async () => {
      const { client, disconnect } = await getIosInstanceClient(
        this.client,
        this.resolveIosInstance(flags.id),
      );
      try {
        const result = await client.decrementElement(selector);
        this.outputResult(result, 'Element decremented');
      } finally {
        disconnect();
      }
    });
  }
}
