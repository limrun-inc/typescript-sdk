import { Args } from '@oclif/core';
import { BaseCommand } from '../../../base-command';
import { describeAxResult } from '../../../lib/ax-result';
import { getIosInstanceClient } from '../../../lib/instance-client-factory';
import {
  iosIdFlag,
  iosSelectorFlags,
  iosSelectorFromFlags,
  missingIosSelectorMessage,
} from '../../../lib/ios-selector-flags';

export default class IosAxCustomAction extends BaseCommand {
  static summary = "Perform one of an iOS element's custom accessibility actions";
  static description =
    "Find one element on the current iOS screen by the fields of lim ios ax tree and perform one of the actions its `custom_actions` lists, such as a list row's swipe actions Delete or Archive, without swiping. An unknown name fails with code action_failed. Every selector flag given must match, and exactly one element must match them.";
  static examples = [
    '<%= config.bin %> ios ax custom-action Delete --ax-label-contains "Invoice"',
    '<%= config.bin %> ios ax custom-action Archive --type Cell --ax-label "Lunch" --json',
  ];

  static args = {
    name: Args.string({ description: 'The action name, as `custom_actions` lists it.', required: true }),
  };

  static flags = {
    ...BaseCommand.baseFlags,
    id: iosIdFlag,
    ...iosSelectorFlags,
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(IosAxCustomAction);
    this.setParsedFlags(flags);
    const selector = iosSelectorFromFlags(flags);
    if (Object.keys(selector).length === 0) this.error(missingIosSelectorMessage);

    await this.withAuth(async () => {
      const { client, disconnect } = await getIosInstanceClient(
        this.client,
        this.resolveIosInstance(flags.id),
      );
      try {
        const result = await client.axCustom(selector, args.name);
        this.outputResult(result, describeAxResult(`Performed ${args.name} on`, result));
      } finally {
        disconnect();
      }
    });
  }
}
