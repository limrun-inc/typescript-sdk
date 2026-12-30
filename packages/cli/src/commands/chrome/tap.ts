import { Args, Flags } from '@oclif/core';
import { BaseCommand } from '../../base-command';
import { desktopIdFlag } from '../../lib/desktop-platform';

export default class ChromeTap extends BaseCommand {
  static summary = 'Click at a point on a Chrome instance';
  static description =
    'Move the pointer to a point and click. Coordinates are pixels of lim chrome screenshot, from the top-left corner.';
  static examples = ['<%= config.bin %> chrome tap 640 360', '<%= config.bin %> chrome tap 640 360 --right'];

  static args = {
    x: Args.integer({ description: 'X coordinate in screenshot pixels', required: true }),
    y: Args.integer({ description: 'Y coordinate in screenshot pixels', required: true }),
  };

  static flags = {
    ...BaseCommand.baseFlags,
    id: desktopIdFlag('chrome'),
    right: Flags.boolean({ description: 'Click with the right button, for context menus.', default: false }),
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(ChromeTap);
    this.setParsedFlags(flags);
    await this.withAuth(async () => {
      const { id, client } = await this.resolveChromeClient(flags.id);
      await client.tap({ x: args.x, y: args.y }, flags.right ? { button: 'right' } : undefined);
      this.outputResult(
        { ok: true, instanceId: id, x: args.x, y: args.y, button: flags.right ? 'right' : 'left' },
        `Clicked at (${args.x}, ${args.y})`,
      );
    });
  }
}
