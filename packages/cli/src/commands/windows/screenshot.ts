import { Args, Flags } from '@oclif/core';
import fs from 'fs';
import { BaseCommand } from '../../base-command';

export default class WindowsScreenshot extends BaseCommand {
  static summary = 'Save a screenshot of a Windows instance';
  static description =
    'Save the screen of a Windows instance as a JPEG. Its pixels are the coordinates tap, scroll and drag take.';
  static examples = ['<%= config.bin %> windows screenshot screen.jpg'];

  static args = {
    path: Args.string({ description: 'File path to write the JPEG to.', required: true }),
  };

  static flags = {
    ...BaseCommand.baseFlags,
    id: Flags.string({ description: 'Windows instance ID. Defaults to the last created Windows instance.' }),
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(WindowsScreenshot);
    this.setParsedFlags(flags);
    await this.withAuth(async () => {
      const { client } = await this.resolveWindowsClient(flags.id);
      const image = await client.screenshot();
      fs.writeFileSync(args.path, image);
      this.outputResult({ path: args.path, bytes: image.length }, `Saved screenshot to ${args.path}`);
    });
  }
}
