import { Flags } from '@oclif/core';
import { BaseCommand } from '../../../base-command';

export default class MacosAxFocused extends BaseCommand {
  static summary = 'Show the element typed text would go to on a macOS instance';
  static description =
    'Read the element that has keyboard focus, without its children, or say that none has it.';
  static examples = [
    '<%= config.bin %> macos ax focused',
    '<%= config.bin %> macos ax focused --id <instance-ID> --json',
  ];

  static flags = {
    ...BaseCommand.baseFlags,
    id: Flags.string({ description: 'macOS instance ID. Defaults to the last created macOS instance.' }),
  };

  async run(): Promise<void> {
    const { flags } = await this.parse(MacosAxFocused);
    this.setParsedFlags(flags);
    await this.withAuth(async () => {
      const { id, client } = await this.resolveMacosClient(flags.id);
      const focus = await client.focusedElement();
      this.outputResult(
        { instanceId: id, ...focus },
        focus.element ? JSON.stringify(focus.element, null, 2) : 'No element has focus.',
      );
    });
  }
}
