import { Flags } from '@oclif/core';
import type { MacosElementTreeOptions } from '@limrun/api';
import { BaseCommand } from '../../../base-command';

export default class MacosAxTree extends BaseCommand {
  static summary = 'Get the UI element tree from a macOS instance';
  static description =
    "Inspect the accessibility hierarchy of the frontmost app on a macOS instance, after any system prompt in front of it, such as a password prompt. Frames are pixels of lim macos screenshot, so a frame's center is a point lim macos tap takes. Each element's `actions` lists what lim macos ax action and ax custom-action can do with it. Use `--json` for structured output that agents can search or feed into later automation steps.";
  static examples = [
    '<%= config.bin %> macos ax tree',
    '<%= config.bin %> macos ax tree --id <instance-ID>',
    '<%= config.bin %> macos ax tree --json',
    '<%= config.bin %> macos ax tree --wait-for-idle-timeout-ms 3000',
  ];

  static flags = {
    ...BaseCommand.baseFlags,
    'visible-only': Flags.boolean({
      description: 'Skip offscreen branches while reading the tree. The default reads the full tree.',
      default: false,
    }),
    'wait-for-idle-timeout-ms': Flags.integer({
      description:
        'Wait up to this many milliseconds for the screen to settle before reading. Warns on stderr when it does not.',
      min: 0,
      max: 30_000,
    }),
    id: Flags.string({ description: 'macOS instance ID. Defaults to the last created macOS instance.' }),
  };

  async run(): Promise<void> {
    const { flags } = await this.parse(MacosAxTree);
    this.setParsedFlags(flags);
    const waitForIdleTimeoutMs = flags['wait-for-idle-timeout-ms'];
    const options: MacosElementTreeOptions = {
      visibleOnly: flags['visible-only'],
      ...(waitForIdleTimeoutMs !== undefined ? { waitForIdleTimeoutMs } : {}),
    };

    await this.withAuth(async () => {
      const { client } = await this.resolveMacosClient(flags.id);
      const read = await client.readElementTree(undefined, options);
      if (read.idle === false) {
        this.warn(
          `The screen was still changing after ${waitForIdleTimeoutMs} ms; the tree may be mid-change.`,
        );
      }
      if (flags.json) {
        this.outputJson(read.tree);
      } else {
        this.log(JSON.stringify(read.tree, null, 2));
      }
    });
  }
}
