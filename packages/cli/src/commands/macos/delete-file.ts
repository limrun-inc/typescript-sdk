import { Args, Flags } from '@oclif/core';
import { BaseCommand } from '../../base-command';

export default class MacosDeleteFile extends BaseCommand {
  static summary = 'Delete a file or folder in a macOS instance';
  static description =
    "Delete a guest file, or a folder with everything in it, absolute or relative to the guest user's home. Deleting a synced folder makes the next sync into it send every file.";
  static examples = [
    '<%= config.bin %> macos delete-file Desktop/old.txt',
    '<%= config.bin %> macos delete-file sync/MyApp',
  ];

  static args = {
    path: Args.string({
      description: "Guest file or folder, absolute or relative to the guest user's home.",
      required: true,
    }),
  };

  static flags = {
    ...BaseCommand.baseFlags,
    id: Flags.string({ description: 'macOS instance ID. Defaults to the last created macOS instance.' }),
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(MacosDeleteFile);
    this.setParsedFlags(flags);
    await this.withAuth(async () => {
      const { client } = await this.resolveMacosClient(flags.id);
      try {
        await client.deleteFile(args.path);
        this.outputResult({ deleted: args.path }, `Deleted ${args.path}`);
      } finally {
        client.disconnect();
      }
    });
  }
}
