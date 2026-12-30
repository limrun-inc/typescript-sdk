import { spawnSync } from 'child_process';
import { Command } from '@oclif/core';
import prompts from 'prompts';
import { buildPreview, hasSwiftCompiler, isPreviewBuilt, previewUsage, runPreview } from '../lib/preview';

const DOWNLOAD = 'a Swift compiler from swift.org into ~/.lim/preview (1.7 GB, 5.2 GB on disk)';

export default class Preview extends Command {
  static summary = 'Show a SwiftUI app in your browser while you edit it, without a simulator';
  static description = `Runs on your Mac and needs no Limrun account. It needs Xcode, and Chrome or another Chromium browser. The app updates when you save a file. It looks close to iOS, not identical, and not every app runs: for those, and for the exact look, use \`lim run\`.

The first run downloads ${DOWNLOAD}. \`lim preview setup\` downloads and builds it without showing an app.

While the preview runs, other commands use the app and print what is on its screen: describe, tap, swipe, pinch, type, set, scroll, wait-for, open-url, show, restart, info, inspect, app-log, defaults, record, screenshot and stop. \`lim preview help\` explains each one.`;
  static usage = 'preview [APP | COMMAND] [OPTIONS]';
  static examples = [
    { description: 'Show the app in this folder', command: '<%= config.bin %> preview' },
    { description: 'Show another project, or one Swift file', command: '<%= config.bin %> preview ~/MyApp' },
    { description: 'Show it without opening a page', command: '<%= config.bin %> preview serve ~/MyApp' },
    { description: 'Read the screen', command: '<%= config.bin %> preview describe' },
    { description: 'Tap something on it', command: '<%= config.bin %> preview tap "Add"' },
    { description: 'Save a picture', command: '<%= config.bin %> preview screenshot screen.png' },
    { description: 'Stop the preview of this folder', command: '<%= config.bin %> preview stop' },
    {
      description: 'Make a folder that any web server can host',
      command: '<%= config.bin %> preview build ~/MyApp -o dist',
    },
  ];
  // The preview reads its own command line.
  static strict = false;

  async run(): Promise<void> {
    if (this.argv[0] === 'help') return this.log(previewUsage());
    const isSetup = this.argv[0] === 'setup';
    if (!isPreviewBuilt()) {
      const status = await this.prepare(isSetup);
      if (status > 128) this.exit(status); // stopped by a signal, such as Ctrl-C
      if (status !== 0) this.error('The preview could not be built. The reason is above.', { exit: status });
    }
    if (isSetup) this.log('The preview is ready. Show an app with: lim preview ~/MyApp');
    else process.exitCode = await runPreview(this.argv);
  }

  private async prepare(isSetup: boolean): Promise<number> {
    if (process.platform !== 'darwin') {
      this.error('`lim preview` needs a Mac. `lim run` shows your app on a cloud simulator instead.');
    }
    if (spawnSync('/usr/bin/xcode-select', ['--print-path']).status !== 0) {
      this.error('`lim preview` needs Xcode. Install it from the App Store, open it once, and try again.');
    }
    if (hasSwiftCompiler()) {
      this.logToStderr('Building the preview. This happens after an update and takes a minute or two.');
    } else {
      if (!isSetup) await this.askToDownload();
      this.logToStderr(`Downloading ${DOWNLOAD}, then building the preview. This happens once.`);
    }
    return buildPreview();
  }

  private async askToDownload(): Promise<void> {
    if (!process.stdin.isTTY || !process.stderr.isTTY) {
      this.error(`The preview first downloads ${DOWNLOAD}. To do that, run: lim preview setup`);
    }
    const { yes } = await prompts({
      type: 'confirm',
      name: 'yes',
      message: `The preview first downloads ${DOWNLOAD}. Continue?`,
      initial: true,
      stdout: process.stderr,
    });
    if (!yes) this.exit(1);
  }
}
