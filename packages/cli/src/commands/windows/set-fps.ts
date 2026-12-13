import { Args, Flags } from '@oclif/core';
import { BaseCommand } from '../../base-command';

export default class WindowsSetFps extends BaseCommand {
  static summary = 'Change the refresh rate of a running Windows GPU display';
  static description =
    'Use 30 Hz for automation or 60 Hz for smoother motion. The rate stays in effect when viewers disconnect. Requires control permission.';
  static examples = ['<%= config.bin %> windows set-fps 60', '<%= config.bin %> windows set-fps 30'];

  static args = {
    fps: Args.string({ description: 'Refresh rate in Hz', options: ['30', '60'], required: true }),
  };

  static flags = {
    ...BaseCommand.baseFlags,
    id: Flags.string({ description: 'Windows instance ID. Defaults to the last created Windows instance.' }),
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(WindowsSetFps);
    this.setParsedFlags(flags);
    await this.withAuth(async () => {
      const { id, client } = await this.resolveWindowsClient(flags.id);
      const fps = args.fps === '60' ? 60 : 30;
      await client.setFps(fps);
      this.outputResult({ ok: true, instanceId: id, fps }, `Display set to ${fps} Hz`);
    });
  }
}
