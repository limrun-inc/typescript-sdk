import { Args, Flags } from '@oclif/core';
import { BaseCommand } from '../../base-command';

export default class WindowsTap extends BaseCommand {
  static summary = 'Click at a point on a Windows instance';
  static description =
    'Move the pointer to a point and click. Coordinates are pixels of lim windows screenshot, from the top-left corner.';
  static examples = [
    '<%= config.bin %> windows tap 640 360',
    '<%= config.bin %> windows tap 640 360 --right',
  ];

  static args = {
    x: Args.integer({ description: 'X coordinate in screenshot pixels', required: true }),
    y: Args.integer({ description: 'Y coordinate in screenshot pixels', required: true }),
  };

  static flags = {
    ...BaseCommand.baseFlags,
    id: Flags.string({ description: 'Windows instance ID. Defaults to the last created Windows instance.' }),
    right: Flags.boolean({ description: 'Click with the right button, for context menus.', default: false }),
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(WindowsTap);
    this.setParsedFlags(flags);
    await this.withAuth(async () => {
      const { id, client } = await this.resolveWindowsClient(flags.id);
      await client.tap({ x: args.x, y: args.y }, flags.right ? { button: 'right' } : undefined);
      this.outputResult(
        { ok: true, instanceId: id, x: args.x, y: args.y, button: flags.right ? 'right' : 'left' },
        `Clicked at (${args.x}, ${args.y})`,
      );
    });
  }
}
