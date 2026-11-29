import { Args, Flags } from '@oclif/core';
import { BaseCommand } from '../../base-command';
import { formatBytes } from '../../lib/bytes';

export default class MacosLs extends BaseCommand {
  static summary = 'List a folder in a macOS instance';
  static description =
    "List a guest folder, absolute or relative to the guest user's home; the home when omitted. Links are listed as themselves.";
  static examples = ['<%= config.bin %> macos ls', '<%= config.bin %> macos ls sync/MyApp --json'];

  static args = {
    path: Args.string({
      description: "Guest folder to list. Defaults to the guest user's home.",
      required: false,
    }),
  };

  static flags = {
    ...BaseCommand.baseFlags,
    id: Flags.string({ description: 'macOS instance ID. Defaults to the last created macOS instance.' }),
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(MacosLs);
    this.setParsedFlags(flags);
    await this.withAuth(async () => {
      const { client } = await this.resolveMacosClient(flags.id);
      try {
        const entries = await client.listFiles(args.path);
        if (flags.json) {
          this.outputJson(entries);
          return;
        }
        this.outputTable(
          ['Type', 'Size', 'Path'],
          entries.map((entry) => [
            entry.isDirectory ? 'directory' : 'file',
            entry.size === undefined ? '' : formatBytes(entry.size),
            entry.path,
          ]),
        );
      } finally {
        client.disconnect();
      }
    });
  }
}
