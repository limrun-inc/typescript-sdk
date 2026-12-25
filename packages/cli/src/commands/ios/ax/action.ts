import { Args } from '@oclif/core';
import type { Ios } from '@limrun/api';
import { BaseCommand } from '../../../base-command';
import { describeAxResult } from '../../../lib/ax-result';
import { getIosInstanceClient } from '../../../lib/instance-client-factory';
import {
  iosAxStandardActions,
  iosIdFlag,
  iosSelectorFlags,
  iosSelectorFromFlags,
  missingIosSelectorMessage,
} from '../../../lib/ios-selector-flags';

export default class IosAxAction extends BaseCommand {
  static summary = 'Perform an accessibility action on an iOS element';
  static description =
    "Find one element on the current iOS screen by the fields of lim ios ax tree and perform an accessibility action on it, without a touch: press activates it, increment and decrement step a slider or stepper, cancel is the element's escape, which dismisses a sheet or modal or goes back, and scrollToVisible scrolls it on screen. Every selector flag given must match, and exactly one element must match them.";
  static examples = [
    '<%= config.bin %> ios ax action press --ax-label "Submit"',
    '<%= config.bin %> ios ax action cancel --ax-label "Settings"',
    '<%= config.bin %> ios ax action scrollToVisible --ax-unique-id footer --json',
  ];

  static args = {
    action: Args.string({
      description: 'The action to perform.',
      required: true,
      options: [...iosAxStandardActions],
    }),
  };

  static flags = {
    ...BaseCommand.baseFlags,
    id: iosIdFlag,
    ...iosSelectorFlags,
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(IosAxAction);
    this.setParsedFlags(flags);
    const selector = iosSelectorFromFlags(flags);
    if (Object.keys(selector).length === 0) this.error(missingIosSelectorMessage);

    await this.withAuth(async () => {
      const { client, disconnect } = await getIosInstanceClient(
        this.client,
        this.resolveIosInstance(flags.id),
      );
      try {
        const result = await client.axAction(selector, args.action as Ios.AxStandardAction);
        this.outputResult(result, describeAxResult(`Performed ${args.action} on`, result));
      } finally {
        disconnect();
      }
    });
  }
}
