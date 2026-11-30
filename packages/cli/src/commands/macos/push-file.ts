import path from 'path';
import { Args, Flags } from '@oclif/core';
import { BaseCommand } from '../../base-command';

export default class MacosPushFile extends BaseCommand {
  static summary = 'Push a local file to a macOS instance';
  static description =
    "Upload a local file to a guest path, absolute or relative to the guest user's home. Parent folders are created, a file already there is replaced, and the file belongs to the guest user. To upload a folder, use `macos sync`.";
  static examples = [
    '<%= config.bin %> macos push-file ./config.json Desktop/config.json',
    '<%= config.bin %> macos push-file ./fixture.db /tmp/fixture.db --json',
  ];

  static args = {
    path: Args.string({ description: 'Local file to upload.', required: true }),
    destination: Args.string({
      description: "Guest path to write, absolute or relative to the guest user's home.",
      required: true,
    }),
  };

  static flags = {
    ...BaseCommand.baseFlags,
    id: Flags.string({ description: 'macOS instance ID. Defaults to the last created macOS instance.' }),
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(MacosPushFile);
    this.setParsedFlags(flags);
    await this.withAuth(async () => {
      const { client } = await this.resolveMacosClient(flags.id);
      try {
        const remotePath = await client.pushFile(path.resolve(args.path), args.destination);
        this.outputResult({ remotePath }, remotePath);
      } finally {
        client.disconnect();
      }
    });
  }
}
