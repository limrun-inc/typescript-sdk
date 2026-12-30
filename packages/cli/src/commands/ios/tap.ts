import { Flags } from '@oclif/core';
import { BaseCommand } from '../../base-command';
import {
  getIosInstanceClient,
  ensureDaemonSession,
  sendSessionCommand,
} from '../../lib/instance-client-factory';
import { tapCoordinateArgs } from '../../lib/tap-coordinate-args';

export default class IosTap extends BaseCommand {
  static summary = 'Tap at coordinates on a running iOS instance';
  static description =
    'Tap a specific coordinate on the active screen of a running iOS instance. Use --display to override the active Duo panel. Use this when element selectors are unavailable or when automating canvas-style UIs.';
  static examples = [
    '<%= config.bin %> ios tap 100 200',
    '<%= config.bin %> ios tap 100 200 --id <instance-ID>',
  ];

  static args = tapCoordinateArgs('screen points for the current device view', 'lim ios ax tap --ax-label');

  static flags = {
    ...BaseCommand.baseFlags,
    display: Flags.string({
      options: ['outer', 'inner'],
      description: 'Override the active iPhone Duo display.',
    }),
    id: Flags.string({
      description: 'iOS instance ID to target. Defaults to the last created iOS instance.',
    }),
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(IosTap);
    this.setParsedFlags(flags);

    await this.withAuth(async () => {
      const resolvedInstance = this.resolveIosInstance(flags.id);
      const id = resolvedInstance.id;
      if (false) {
        this.error('ios tap only supports iOS instances');
      }

      if (!flags.display && (await ensureDaemonSession(resolvedInstance))) {
        await sendSessionCommand(id, 'tap', [args.x, args.y]);
      } else {
        const { client, disconnect } = await getIosInstanceClient(this.client, resolvedInstance);
        try {
          if (flags.display) await client.tapDisplay(flags.display as 'outer' | 'inner', args.x, args.y);
          else await client.tap(args.x, args.y);
        } finally {
          disconnect();
        }
      }
      this.outputResult(
        { ok: true, instanceId: resolvedInstance.id, x: args.x, y: args.y, display: flags.display },
        `Tapped at (${args.x}, ${args.y})`,
      );
    });
  }
}
