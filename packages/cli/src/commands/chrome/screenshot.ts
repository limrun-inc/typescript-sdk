import { Args } from '@oclif/core';
import fs from 'fs';
import { BaseCommand } from '../../base-command';
import { desktopIdFlag } from '../../lib/desktop-platform';

export default class ChromeScreenshot extends BaseCommand {
  static summary = 'Save a screenshot of a Chrome instance';
  static description =
    'Save the screen of a Chrome instance as a JPEG. Its pixels are the coordinates tap, scroll and drag take.';
  static examples = ['<%= config.bin %> chrome screenshot screen.jpg'];

  static args = {
    path: Args.string({ description: 'File path to write the JPEG to.', required: true }),
  };

  static flags = {
    ...BaseCommand.baseFlags,
    id: desktopIdFlag('chrome'),
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(ChromeScreenshot);
    this.setParsedFlags(flags);
    await this.withAuth(async () => {
      const { client } = await this.resolveChromeClient(flags.id);
      const image = await client.screenshot();
      fs.writeFileSync(args.path, image);
      this.outputResult({ path: args.path, bytes: image.length }, `Saved screenshot to ${args.path}`);
    });
  }
}
