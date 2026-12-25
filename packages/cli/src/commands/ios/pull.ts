import { Args, Flags } from '@oclif/core';
import { BaseCommand } from '../../base-command';
import { getIosInstanceClient } from '../../lib/instance-client-factory';

export default class IosPull extends BaseCommand {
  static summary = 'Pull a file or folder from the iOS simulator';
  static description =
    'Download a file or folder from the simulator sandbox. With --bundle-id, the remote path is a relative path inside that app container instead. A folder is unpacked locally, merging with what is already there. When the local path is an existing folder, the file or folder lands inside it under its own name.';
  static examples = [
    '<%= config.bin %> ios pull test.txt',
    '<%= config.bin %> ios pull Documents ./documents --bundle-id com.example.app --container-type data',
    '<%= config.bin %> ios pull Library/Caches ./out/ --bundle-id com.example.app --json',
  ];

  static args = {
    name: Args.string({
      description:
        'Remote file or folder in the simulator sandbox, or a relative path inside the app container when --bundle-id is provided.',
      required: true,
    }),
    path: Args.string({
      description: "Local path to write. Defaults to the remote's name in the current directory.",
      required: false,
    }),
  };

  static flags = {
    ...BaseCommand.baseFlags,
    id: Flags.string({
      description: 'iOS instance ID to target. Defaults to the last created iOS instance.',
    }),
    'bundle-id': Flags.string({
      description: 'Bundle ID of the installed app whose container should be read.',
    }),
    'container-type': Flags.string({
      description:
        "Container to target when --bundle-id is provided: 'app', 'data', or a specific App Group identifier. Defaults to 'app'.",
      dependsOn: ['bundle-id'],
    }),
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(IosPull);
    this.setParsedFlags(flags);

    await this.withAuth(async () => {
      const resolvedInstance = this.resolveIosInstance(flags.id);
      const { client, disconnect } = await getIosInstanceClient(this.client, resolvedInstance);
      try {
        const result = await client.pull(
          args.name,
          args.path,
          flags['bundle-id'] ?
            { bundleId: flags['bundle-id'], containerType: flags['container-type'] }
          : undefined,
        );
        this.outputResult({ localPath: result.path, isDirectory: result.isDirectory }, result.path);
      } finally {
        disconnect();
      }
    });
  }
}
