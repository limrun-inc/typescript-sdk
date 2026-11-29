import { Args, Flags } from '@oclif/core';
import { BaseCommand } from '../../base-command';

export default class MacosPull extends BaseCommand {
  static summary = 'Pull a file or folder from a macOS instance';
  static description =
    "Download a guest file or folder, absolute or relative to the guest user's home. A folder is unpacked locally, merging with what is already there. When the local path is an existing folder, the file or folder lands inside it under its own name.";
  static examples = [
    '<%= config.bin %> macos pull Library/Logs/app.log',
    '<%= config.bin %> macos pull sync/MyApp/.build/release ./release',
    '<%= config.bin %> macos pull /tmp/report.json ./out/ --json',
  ];

  static args = {
    remote: Args.string({
      description: "Guest file or folder, absolute or relative to the guest user's home.",
      required: true,
    }),
    path: Args.string({
      description: "Local path to write. Defaults to the remote's name in the current directory.",
      required: false,
    }),
  };

  static flags = {
    ...BaseCommand.baseFlags,
    id: Flags.string({ description: 'macOS instance ID. Defaults to the last created macOS instance.' }),
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(MacosPull);
    this.setParsedFlags(flags);
    await this.withAuth(async () => {
      const { client } = await this.resolveMacosClient(flags.id);
      try {
        const result = await client.pull(args.remote, args.path);
        this.outputResult({ localPath: result.path, isDirectory: result.isDirectory }, result.path);
      } finally {
        client.disconnect();
      }
    });
  }
}
