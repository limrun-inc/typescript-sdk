import { Args, Flags } from '@oclif/core';
import { BaseCommand } from '../../../base-command';
import {
  iosSelectorFlagNames,
  iosSelectorFlags,
  iosSelectorFromFlags,
} from '../../../lib/ios-selector-flags';
import {
  getIosInstanceClient,
  ensureDaemonSession,
  sendSessionCommand,
} from '../../../lib/instance-client-factory';

export default class IosSetText extends BaseCommand {
  static summary = 'Set text on an iOS element directly via accessibility';
  static hiddenAliases = ['ios:set-text'];
  static description =
    'Set the value of a text field instantly through the accessibility API, without typing key events. ' +
    'Much faster than `ios type` for long strings, but key-event-driven text delegates do not fire; ' +
    'use `ios type` to simulate real typing. Target an element with selector flags, or `--focused` for ' +
    'whatever field currently has focus.';
  static examples = [
    '<%= config.bin %> ios ax set-value "user@example.com" --ax-unique-id email_field',
    '<%= config.bin %> ios ax set-value "long text to paste" --focused',
    '<%= config.bin %> ios ax set-value "Hello" --ax-label "Message" --id <instance-ID>',
  ];

  static args = {
    text: Args.string({ description: 'The text value to set', required: true }),
  };

  static flags = {
    ...BaseCommand.baseFlags,
    id: Flags.string({
      description: 'iOS instance ID to target. Defaults to the last created iOS instance.',
    }),
    focused: Flags.boolean({
      description: 'Target the currently focused element instead of matching a selector.',
      default: false,
      exclusive: iosSelectorFlagNames,
    }),
    ...iosSelectorFlags,
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(IosSetText);
    this.setParsedFlags(flags);

    const selector = iosSelectorFromFlags(flags);

    if (!flags.focused && Object.keys(selector).length === 0) {
      this.error(
        'Provide a selector flag such as --ax-unique-id or --ax-label, or pass --focused to target the focused field.',
      );
    }
    const target = flags.focused ? undefined : selector;

    await this.withAuth(async () => {
      const resolvedInstance = this.resolveIosInstance(flags.id);
      const id = resolvedInstance.id;

      if (await ensureDaemonSession(resolvedInstance)) {
        const result = await sendSessionCommand(id, 'set-text', [args.text, target]);
        if (flags.json) this.outputJson(result);
        else this.log('Text set');
        return;
      }

      const { client, disconnect } = await getIosInstanceClient(this.client, resolvedInstance);
      try {
        const result = await client.setElementValue(args.text, target);
        if (flags.json) this.outputJson(result);
        else this.log('Text set');
      } finally {
        disconnect();
      }
    });
  }
}
