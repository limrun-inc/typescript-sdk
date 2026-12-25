import { Flags } from '@oclif/core';
import { BaseCommand } from '../../base-command';
import { getIosInstanceClient } from '../../lib/instance-client-factory';
import { untilInterrupted } from '../../lib/interrupted';

export default class IosSyslog extends BaseCommand {
  static summary = 'Stream syslog from a running iOS instance';
  static description =
    'Stream simulator syslog lines from a running iOS instance until interrupted. This is useful for low-level debugging beyond app-specific stdout/stderr.';
  static examples = [
    '<%= config.bin %> ios syslog',
    '<%= config.bin %> ios syslog --id <instance-ID>',
    '<%= config.bin %> ios syslog --json',
  ];

  static args = {};

  static flags = {
    ...BaseCommand.baseFlags,
    id: Flags.string({
      description: 'iOS instance ID to target. Defaults to the last created iOS instance.',
    }),
  };

  async run(): Promise<void> {
    const { flags } = await this.parse(IosSyslog);
    this.setParsedFlags(flags);

    await this.withAuth(async () => {
      const resolvedInstance = this.resolveIosInstance(flags.id);
      const id = resolvedInstance.id;
      if (false) {
        this.error('ios syslog only supports iOS instances');
      }

      const { client, disconnect } = await getIosInstanceClient(this.client, resolvedInstance);

      try {
        const stream = client.streamSyslog();
        stream.on('line', (line: string) => {
          if (flags.json) {
            this.outputEvent({ line });
          } else {
            process.stdout.write(line + '\n');
          }
        });
        // The stream can report an error and go on, so only its close ends the command.
        stream.on('error', (err: Error) => {
          this.warn(`Syslog stream error: ${err.message}`);
        });

        await untilInterrupted((end) => {
          stream.on('close', () => end('The syslog stream ended.'));
        });
        stream.stop();
      } finally {
        disconnect();
      }
    });
  }
}
