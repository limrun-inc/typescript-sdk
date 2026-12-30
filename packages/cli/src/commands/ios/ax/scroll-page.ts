import { Args } from '@oclif/core';
import type { Ios } from '@limrun/api';
import { BaseCommand } from '../../../base-command';
import { describeAxResult } from '../../../lib/ax-result';
import { getIosInstanceClient } from '../../../lib/instance-client-factory';
import {
  iosAxScrollDirections,
  iosIdFlag,
  iosSelectorFlags,
  iosSelectorFromFlags,
  missingIosSelectorMessage,
} from '../../../lib/ios-selector-flags';

export default class IosAxScrollPage extends BaseCommand {
  static summary = 'Scroll an iOS scroll view by one page';
  static description =
    'Find one element on the current iOS screen by the fields of lim ios ax tree and scroll the scroll view it is in by one page, through accessibility instead of a swipe: down reveals what is below. Every selector flag given must match, and exactly one element must match them.';
  static examples = [
    '<%= config.bin %> ios ax scroll-page down --type Table',
    '<%= config.bin %> ios ax scroll-page right --ax-unique-id photoCarousel --json',
  ];

  static args = {
    direction: Args.string({
      description: 'Which way to scroll.',
      required: true,
      options: [...iosAxScrollDirections],
    }),
  };

  static flags = {
    ...BaseCommand.baseFlags,
    id: iosIdFlag,
    ...iosSelectorFlags,
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(IosAxScrollPage);
    this.setParsedFlags(flags);
    const selector = iosSelectorFromFlags(flags);
    if (Object.keys(selector).length === 0) this.error(missingIosSelectorMessage);

    await this.withAuth(async () => {
      const { client, disconnect } = await getIosInstanceClient(
        this.client,
        this.resolveIosInstance(flags.id),
      );
      try {
        const result = await client.axScrollPage(selector, args.direction as Ios.AxScrollDirection);
        this.outputResult(result, describeAxResult(`Scrolled ${args.direction} from`, result));
      } finally {
        disconnect();
      }
    });
  }
}
