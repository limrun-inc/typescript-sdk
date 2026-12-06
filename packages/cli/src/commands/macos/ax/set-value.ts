import { Args, Flags } from '@oclif/core';
import { BaseCommand } from '../../../base-command';
import {
  macosSelectorFlagNames,
  macosSelectorFlags,
  macosSelectorFromFlags,
} from '../../../lib/macos-selector-flags';

export default class MacosAxSetValue extends BaseCommand {
  static summary = 'Set text on a macOS element directly via accessibility';
  static description =
    'Set the value of a text field instantly through the accessibility API, without key events. ' +
    'Much faster than `lim macos type` for long strings, but the app sees no key presses; ' +
    'use `lim macos type` to simulate real typing. Target an element with selector flags, or `--focused` for ' +
    'whatever field currently has focus.';
  static examples = [
    '<%= config.bin %> macos ax set-value "user@example.com" --ax-unique-id emailField',
    '<%= config.bin %> macos ax set-value "long text to paste" --focused',
    '<%= config.bin %> macos ax set-value "Hello" --ax-label "Message" --id <instance-ID>',
  ];

  static args = {
    text: Args.string({ description: 'The text value to set', required: true }),
  };

  static flags = {
    ...BaseCommand.baseFlags,
    id: Flags.string({ description: 'macOS instance ID. Defaults to the last created macOS instance.' }),
    focused: Flags.boolean({
      description: 'Target the currently focused element instead of matching a selector.',
      default: false,
      exclusive: macosSelectorFlagNames,
    }),
    ...macosSelectorFlags,
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(MacosAxSetValue);
    this.setParsedFlags(flags);
    const selector = macosSelectorFromFlags(flags);
    if (!flags.focused && Object.keys(selector).length === 0) {
      this.error(
        'Provide a selector flag such as --ax-unique-id or --ax-label, or pass --focused to target the focused field.',
      );
    }

    await this.withAuth(async () => {
      const { client } = await this.resolveMacosClient(flags.id);
      const result = await client.setElementValue(args.text, flags.focused ? undefined : selector);
      this.outputResult(result, 'Text set');
    });
  }
}
