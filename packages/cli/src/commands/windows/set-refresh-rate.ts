import { Args, Flags } from '@oclif/core';
import { BaseCommand } from '../../base-command';

export default class WindowsSetRefreshRate extends BaseCommand {
  static summary = 'Change the refresh rate of a running Windows GPU display';
  static description =
    'Use 30 Hz for automation or 60 Hz for smoother motion. The rate stays in effect when viewers disconnect. Requires control permission.';
  static examples = [
    '<%= config.bin %> windows set-refresh-rate 60',
    '<%= config.bin %> windows set-refresh-rate 30',
  ];

  static args = {
    rate: Args.string({ description: 'Refresh rate in Hz', options: ['30', '60'], required: true }),
  };

  static flags = {
    ...BaseCommand.baseFlags,
    id: Flags.string({ description: 'Windows instance ID. Defaults to the last created Windows instance.' }),
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(WindowsSetRefreshRate);
    this.setParsedFlags(flags);
    await this.withAuth(async () => {
      const { id, client } = await this.resolveWindowsClient(flags.id);
      const refreshRate = args.rate === '60' ? 60 : 30;
      await client.setDisplayRefreshRate(refreshRate);
      this.outputResult({ ok: true, instanceId: id, refreshRate }, `Display set to ${refreshRate} Hz`);
    });
  }
}
