import { Args, Flags } from '@oclif/core';
import type { MacosAxMenuItem } from '@limrun/api';
import { BaseCommand } from '../../../base-command';
import { macosIdFlag } from '../../../lib/macos-ax';

export default class MacosAxMenu extends BaseCommand {
  static summary = "List or press a macOS app's menu bar items";
  static description =
    'Without titles, list the menu bar of the frontmost app, with each item\'s shortcut, a checkmark on checked items, and whether it is enabled. With titles, press the item at that path, from the menu bar down, without opening the menus; add --list to list the menu at that path instead. Titles match exactly, then regardless of case with "..." equal to "…". A missing title fails with the titles at that level.';
  static examples = [
    '<%= config.bin %> macos ax menu',
    '<%= config.bin %> macos ax menu File "Export as PDF..."',
    '<%= config.bin %> macos ax menu File --list',
    '<%= config.bin %> macos ax menu View "Show Path Bar" --bundle-id com.apple.finder',
  ];
  static strict = false;

  static args = {
    titles: Args.string({ description: 'Menu item titles from the menu bar down, such as File "Save As…".' }),
  };

  static flags = {
    ...BaseCommand.baseFlags,
    id: macosIdFlag,
    list: Flags.boolean({
      description: 'List the menu at the given titles instead of pressing it.',
      default: false,
    }),
    'bundle-id': Flags.string({
      description: "Use this running app's menu bar instead of the frontmost app's.",
    }),
  };

  async run(): Promise<void> {
    const { argv, flags } = await this.parse(MacosAxMenu);
    this.setParsedFlags(flags);
    const titles = argv as string[];
    const bundleId = flags['bundle-id'];

    await this.withAuth(async () => {
      const { client } = await this.resolveMacosClient(flags.id);
      if (titles.length && !flags.list) {
        const selection = await client.axSelectMenuItem(titles, bundleId ? { bundleId } : undefined);
        const shortcut = selection.shortcut ? ` (${selection.shortcut})` : '';
        this.outputResult(selection, `Pressed ${selection.path.join(' > ')}${shortcut}`);
        return;
      }
      const menu = await client.axListMenuItems({
        ...(titles.length && { path: titles }),
        ...(bundleId && { bundleId }),
      });
      this.outputResult(menu, renderMenu(menu) || 'The menu is empty.');
    });
  }
}

/** The menu as indented lines, with a checkmark on checked items, shortcuts and a mark on disabled ones. */
export function renderMenu(items: MacosAxMenuItem[], depth = 0): string {
  return items
    .flatMap((item) => {
      const check = item.checked ? '✓ ' : '';
      const shortcut = item.shortcut ? `  ${item.shortcut}` : '';
      const disabled = item.enabled ? '' : '  (disabled)';
      const line = `${'  '.repeat(depth)}${check}${item.title}${shortcut}${disabled}`;
      return item.children?.length ? [line, renderMenu(item.children, depth + 1)] : [line];
    })
    .join('\n');
}
