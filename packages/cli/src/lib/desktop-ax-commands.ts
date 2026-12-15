import { Args, Flags } from '@oclif/core';
import type {
  MacosAxStandardAction,
  MacosAxWindowState,
  MacosClient,
  WindowsAxAction,
  WindowsAxWindowState,
  WindowsClient,
} from '@limrun/api';
import { BaseCommand } from '../base-command';
import { describeAxResult } from './ax-result';
import { axActions, axScope, axWindowStates } from './desktop-ax';
import { desktopIdFlag, desktopLabels, type DesktopPlatform } from './desktop-platform';
import {
  desktopSelectorFlags,
  exampleFlags,
  missingSelectorMessage,
  selectorFlagNames,
  selectorFromFlags,
} from './desktop-selector-flags';

// The `lim <platform> ax` commands read and act on a macOS or Windows guest's element tree. Both
// instances answer the same element commands; macOS selects elements by its AX keys and Windows
// by UI Automation's property names, so each command is built once with its platform's flags.

/** "Find one element of the frontmost app by the fields of lim macos ax tree", for help text. */
function findOne(platform: DesktopPlatform, what = 'element'): string {
  return `Find one ${what} of ${axScope[platform]} by the fields of lim ${platform} ax tree`;
}

const exactlyOne = 'Every selector flag given must match, and exactly one element must match them.';

const treeHelp = {
  macos:
    "Inspect the accessibility hierarchy of the frontmost app on a macOS instance, after any system prompt in front of it, such as a password prompt. Frames are pixels of lim macos screenshot, so a frame's center is a point lim macos tap takes. Each element's `actions` lists what lim macos ax action and ax custom-action can do with it.",
  windows:
    "Inspect the UI Automation tree of the windows in front on a Windows instance: menus and dialogs above the foreground window, the foreground window and its owners, then minimized app windows. Elevated windows are in it too. Frames are pixels of lim windows screenshot, so a frame's center is a point lim windows tap takes. Each element's `actions` lists what lim windows ax action can do with it. Elements carry UI Automation's own property names, as Inspect.exe shows them, such as AutomationId, Name, ControlType and ClassName.",
} as const;

export function axTreeCommand(platform: DesktopPlatform): typeof BaseCommand {
  return class AxTree extends BaseCommand {
    static summary = `Get the UI element tree from a ${desktopLabels[platform]} instance`;
    static description = `${treeHelp[platform]} Use \`--json\` for structured output that agents can search or feed into later automation steps.`;
    static examples = [
      `<%= config.bin %> ${platform} ax tree`,
      `<%= config.bin %> ${platform} ax tree --id <instance-ID>`,
      `<%= config.bin %> ${platform} ax tree --json`,
      `<%= config.bin %> ${platform} ax tree --wait-for-idle-timeout-ms 3000`,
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
      id: desktopIdFlag(platform),
    };

    async run(): Promise<void> {
      const { flags } = await this.parse(AxTree);
      this.setParsedFlags(flags);
      const waitForIdleTimeoutMs = flags['wait-for-idle-timeout-ms'];
      const options = {
        visibleOnly: flags['visible-only'],
        ...(waitForIdleTimeoutMs !== undefined ? { waitForIdleTimeoutMs } : {}),
      };

      await this.withAuth(async () => {
        const { result: read } = await this.runPlatformCommand(
          platform,
          flags.id,
          'read-element-tree',
          [undefined, options],
          async (client) => client.readElementTree(undefined, options),
          // The instance waits up to waitForIdleTimeoutMs for the screen to settle before it answers.
          (waitForIdleTimeoutMs ?? 0) + 30_000,
        );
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
  };
}

export function axFocusedCommand(platform: DesktopPlatform): typeof BaseCommand {
  return class AxFocused extends BaseCommand {
    static summary = `Show the element typed text would go to on a ${desktopLabels[platform]} instance`;
    static description =
      'Read the element that has keyboard focus, without its children, or say that none has it.';
    static examples = [
      `<%= config.bin %> ${platform} ax focused`,
      `<%= config.bin %> ${platform} ax focused --id <instance-ID> --json`,
    ];

    static flags = {
      ...BaseCommand.baseFlags,
      id: desktopIdFlag(platform),
    };

    async run(): Promise<void> {
      const { flags } = await this.parse(AxFocused);
      this.setParsedFlags(flags);
      await this.withAuth(async () => {
        const { id, result: focus } = await this.runPlatformCommand(
          platform,
          flags.id,
          'focused-element',
          [],
          async (client) => client.focusedElement(),
        );
        this.outputResult(
          { instanceId: id, ...focus },
          focus.element ? JSON.stringify(focus.element, null, 2) : 'No element has focus.',
        );
      });
    }
  };
}

export function axTapCommand(platform: DesktopPlatform): typeof BaseCommand {
  return class AxTap extends BaseCommand {
    static summary = `Click a ${desktopLabels[platform]} element by accessibility selector`;
    static description = `${findOne(platform)} and click it. ${exactlyOne}`;
    static examples = [
      `<%= config.bin %> ${platform} ax tap ${exampleFlags[platform].label} "Save"`,
      `<%= config.bin %> ${platform} ax tap ${exampleFlags[platform].id} saveButton --id <instance-ID>`,
      `<%= config.bin %> ${platform} ax tap ${exampleFlags[platform].type} Button ${exampleFlags[platform].windowTitle} "Continue" --activate ax`,
    ];

    static flags = {
      ...BaseCommand.baseFlags,
      id: desktopIdFlag(platform),
      ...desktopSelectorFlags(platform),
      activate: Flags.string({
        description:
          'How to activate the element: `click` (default) scrolls it into view and clicks its center with the mouse; `ax` performs an accessibility press without moving the mouse.',
        options: ['click', 'ax'],
      }),
    };

    async run(): Promise<void> {
      const { flags } = await this.parse(AxTap);
      this.setParsedFlags(flags);
      const selector = selectorFromFlags(platform, flags);
      if (Object.keys(selector).length === 0) this.error(missingSelectorMessage(platform));

      await this.withAuth(async () => {
        const options = flags.activate ? { activate: flags.activate as 'click' | 'ax' } : undefined;
        const { result } = await this.runPlatformCommand(
          platform,
          flags.id,
          'tap-element',
          [selector, options],
          async (client) => client.tapElement(selector, options),
        );
        this.outputResult(result, 'Element tapped');
      });
    }
  };
}

export function axSetValueCommand(platform: DesktopPlatform): typeof BaseCommand {
  return class AxSetValue extends BaseCommand {
    static summary = `Set text on a ${desktopLabels[platform]} element directly via accessibility`;
    static description =
      'Set the value of a text field instantly through the accessibility API, without key events. ' +
      `Much faster than \`lim ${platform} type\` for long strings, but the app sees no key presses; ` +
      `use \`lim ${platform} type\` to simulate real typing. Target an element with selector flags, or \`--focused\` for ` +
      'whatever field currently has focus.';
    static examples = [
      `<%= config.bin %> ${platform} ax set-value "user@example.com" ${exampleFlags[platform].id} emailField`,
      `<%= config.bin %> ${platform} ax set-value "long text to paste" --focused`,
      `<%= config.bin %> ${platform} ax set-value "Hello" ${exampleFlags[platform].label} "Message" --id <instance-ID>`,
    ];

    static args = {
      text: Args.string({ description: 'The text value to set', required: true }),
    };

    static flags = {
      ...BaseCommand.baseFlags,
      id: desktopIdFlag(platform),
      focused: Flags.boolean({
        description: 'Target the currently focused element instead of matching a selector.',
        default: false,
        exclusive: selectorFlagNames(platform),
      }),
      ...desktopSelectorFlags(platform),
    };

    async run(): Promise<void> {
      const { args, flags } = await this.parse(AxSetValue);
      this.setParsedFlags(flags);
      const selector = selectorFromFlags(platform, flags);
      if (!flags.focused && Object.keys(selector).length === 0) {
        this.error(
          `Provide a selector flag such as ${exampleFlags[platform].id} or ${exampleFlags[platform].label}, or pass --focused to target the focused field.`,
        );
      }

      await this.withAuth(async () => {
        const target = flags.focused ? undefined : selector;
        const { result } = await this.runPlatformCommand(
          platform,
          flags.id,
          'set-text',
          [args.text, target],
          async (client) => client.setElementValue(args.text, target),
        );
        this.outputResult(result, 'Text set');
      });
    }
  };
}

const steppers = { macos: 'slider or stepper', windows: 'slider or spinner' } as const;

/** `ax increment` and `ax decrement`: one step of a slider, stepper or spinner. */
export function axStepCommand(
  platform: DesktopPlatform,
  direction: 'increment' | 'decrement',
): typeof BaseCommand {
  const verb = direction === 'increment' ? 'Increment' : 'Decrement';
  return class AxStep extends BaseCommand {
    static summary = `${verb} a ${desktopLabels[platform]} ${steppers[platform]} by accessibility selector`;
    static description = `${findOne(
      platform,
    )} and perform its accessibility ${direction} action, one step. Same as \`lim ${platform} ax action ${direction}\`. ${exactlyOne}`;
    static examples = [
      `<%= config.bin %> ${platform} ax ${direction} ${exampleFlags[platform].label} "Volume"`,
      `<%= config.bin %> ${platform} ax ${direction} ${exampleFlags[platform].type} Slider --id <instance-ID> --json`,
    ];

    static flags = {
      ...BaseCommand.baseFlags,
      id: desktopIdFlag(platform),
      ...desktopSelectorFlags(platform),
    };

    async run(): Promise<void> {
      const { flags } = await this.parse(AxStep);
      this.setParsedFlags(flags);
      const selector = selectorFromFlags(platform, flags);
      if (Object.keys(selector).length === 0) this.error(missingSelectorMessage(platform));

      await this.withAuth(async () => {
        const { client } = await this.resolvePlatformClient(platform, flags.id);
        const result =
          direction === 'increment' ?
            await client.incrementElement(selector)
          : await client.decrementElement(selector);
        this.outputResult(result, `Element ${direction}ed`);
      });
    }
  };
}

const actionHelp = {
  macos: {
    summary: "Perform one of Apple's standard accessibility actions on a macOS element",
    mouse: 'without moving the mouse',
    actions:
      "The element's `actions` lists the ones it supports: press clicks it, confirm and cancel act as Return and Escape, raise brings a window to the front, showMenu opens its context menu, pick chooses a menu option, scrollToVisible scrolls it on screen, and showAlternateUI and showDefaultUI show and hide controls an app reveals on hover.",
    examples: [
      '<%= config.bin %> macos ax action press --ax-label "Save"',
      '<%= config.bin %> macos ax action showMenu --type Row --ax-label-contains "Invoice"',
      '<%= config.bin %> macos ax action raise --type Window --title "Untitled" --json',
    ],
  },
  windows: {
    summary: 'Perform an accessibility action on a Windows element',
    mouse: 'without moving the mouse except for showMenu',
    actions:
      'press invokes a button, menu item or link, toggles a checkbox, selects a list item or expands a tree item, whichever the element supports first; increment and decrement step a slider; raise brings its app to the front; showMenu opens its context menu with a right click at its center; scrollToVisible scrolls it on screen.',
    examples: [
      '<%= config.bin %> windows ax action press --name "Save"',
      '<%= config.bin %> windows ax action showMenu --control-type ListItem --name-contains "Invoice"',
      '<%= config.bin %> windows ax action raise --control-type Window --name-contains "Notepad" --json',
    ],
  },
} as const;

export function axActionCommand(platform: DesktopPlatform): typeof BaseCommand {
  const help = actionHelp[platform];
  return class AxAction extends BaseCommand {
    static summary = help.summary;
    static description = `${findOne(platform)} and perform an accessibility action on it, ${help.mouse}. ${
      help.actions
    } ${exactlyOne}`;
    static examples = [...help.examples];

    static args = {
      action: Args.string({
        description: 'The action, as the element tree lists it in `actions`.',
        required: true,
        options: [...axActions[platform]],
      }),
    };

    static flags = {
      ...BaseCommand.baseFlags,
      id: desktopIdFlag(platform),
      ...desktopSelectorFlags(platform),
    };

    async run(): Promise<void> {
      const { args, flags } = await this.parse(AxAction);
      this.setParsedFlags(flags);
      const selector = selectorFromFlags(platform, flags);
      if (Object.keys(selector).length === 0) this.error(missingSelectorMessage(platform));

      await this.withAuth(async () => {
        const { client } = await this.resolvePlatformClient(platform, flags.id);
        // The parser holds the action to the platform's own list.
        const result =
          platform === 'macos' ?
            await (client as MacosClient).axAction(
              selectorFromFlags('macos', flags),
              args.action as MacosAxStandardAction,
            )
          : await (client as WindowsClient).axAction(
              selectorFromFlags('windows', flags),
              args.action as WindowsAxAction,
            );
        this.outputResult(result, describeAxResult(`Performed ${args.action} on`, result));
      });
    }
  };
}

const selectorActionHelp = {
  focus: {
    summary: (label: string) => `Give a ${label} element keyboard focus`,
    detail: (platform: DesktopPlatform) => `give it keyboard focus, so lim ${platform} type goes to it`,
    examples: {
      macos: ['--ax-unique-id emailField', '--type TextField --ax-label "Search" --json'],
      windows: ['--automation-id emailField', '--control-type Edit --name "Search" --json'],
    },
    verb: 'Focused',
  },
  expand: {
    summary: (label: string) =>
      label === 'macOS' ?
        'Expand a macOS disclosure triangle, outline row or combo box'
      : `Expand a ${label} tree item, menu item or combo box`,
    detail: (platform: DesktopPlatform) =>
      platform === 'macos' ?
        'expand it: a disclosure triangle, an outline row such as a Finder folder in list view, or a combo box'
      : 'expand it: a tree item such as a folder in File Explorer, a menu item or a combo box',
    examples: {
      macos: ['--type Row --ax-label "Documents"', '--type DisclosureTriangle --id <instance-ID> --json'],
      windows: [
        '--control-type TreeItem --name "Documents"',
        '--control-type ComboBox --id <instance-ID> --json',
      ],
    },
    verb: 'Expanded',
  },
  collapse: {
    summary: (label: string) =>
      label === 'macOS' ?
        'Collapse a macOS disclosure triangle, outline row or combo box'
      : `Collapse a ${label} tree item, menu item or combo box`,
    detail: (platform: DesktopPlatform) =>
      platform === 'macos' ?
        'collapse it: a disclosure triangle, an outline row such as a Finder folder in list view, or a combo box'
      : 'collapse it: a tree item such as a folder in File Explorer, a menu item or a combo box',
    examples: {
      macos: ['--type Row --ax-label "Documents"', '--type DisclosureTriangle --id <instance-ID> --json'],
      windows: [
        '--control-type TreeItem --name "Documents"',
        '--control-type ComboBox --id <instance-ID> --json',
      ],
    },
    verb: 'Collapsed',
  },
} as const;

/** `ax focus`, `ax expand` and `ax collapse`: one action on the selected element. */
export function axSelectorActionCommand(
  platform: DesktopPlatform,
  action: keyof typeof selectorActionHelp,
): typeof BaseCommand {
  const help = selectorActionHelp[action];
  return class AxSelectorAction extends BaseCommand {
    static summary = help.summary(desktopLabels[platform]);
    static description = `${findOne(platform)} and ${help.detail(platform)}. ${exactlyOne}`;
    static examples = help.examples[platform].map(
      (flags) => `<%= config.bin %> ${platform} ax ${action} ${flags}`,
    );

    static flags = {
      ...BaseCommand.baseFlags,
      id: desktopIdFlag(platform),
      ...desktopSelectorFlags(platform),
    };

    async run(): Promise<void> {
      const { flags } = await this.parse(AxSelectorAction);
      this.setParsedFlags(flags);
      const selector = selectorFromFlags(platform, flags);
      if (Object.keys(selector).length === 0) this.error(missingSelectorMessage(platform));

      await this.withAuth(async () => {
        const { client } = await this.resolvePlatformClient(platform, flags.id);
        const result =
          action === 'focus' ? await client.axFocus(selector)
          : action === 'expand' ? await client.axExpand(selector)
          : await client.axCollapse(selector);
        this.outputResult(result, describeAxResult(help.verb, result));
      });
    }
  };
}

export function axSelectCommand(platform: DesktopPlatform): typeof BaseCommand {
  const what =
    platform === 'macos' ?
      'as a click on a table or outline row, a list item or a tab does'
    : 'as a click on a list item, a tab or a radio button does';
  return class AxSelect extends BaseCommand {
    static summary = `Select or deselect a ${desktopLabels[platform]} element, such as a row or a tab`;
    static description = `${findOne(
      platform,
    )} and select it, ${what}, or deselect it with --deselect. ${exactlyOne}`;
    static examples = [
      `<%= config.bin %> ${platform} ax select ${exampleFlags[platform].type} ${
        platform === 'macos' ? 'Row' : 'ListItem'
      } ${exampleFlags[platform].labelContains} "Invoice"`,
      `<%= config.bin %> ${platform} ax select --deselect ${exampleFlags[platform].type} ${
        platform === 'macos' ? 'Row' : 'ListItem'
      } ${exampleFlags[platform].labelContains} "Invoice"`,
    ];

    static flags = {
      ...BaseCommand.baseFlags,
      id: desktopIdFlag(platform),
      deselect: Flags.boolean({ description: 'Deselect the element instead.', default: false }),
      ...desktopSelectorFlags(platform),
    };

    async run(): Promise<void> {
      const { flags } = await this.parse(AxSelect);
      this.setParsedFlags(flags);
      const selector = selectorFromFlags(platform, flags);
      if (Object.keys(selector).length === 0) this.error(missingSelectorMessage(platform));

      await this.withAuth(async () => {
        const { client } = await this.resolvePlatformClient(platform, flags.id);
        const result = await client.axSelect(selector, !flags.deselect);
        this.outputResult(result, describeAxResult(flags.deselect ? 'Deselected' : 'Selected', result));
      });
    }
  };
}

export function axSelectTextCommand(platform: DesktopPlatform): typeof BaseCommand {
  return class AxSelectText extends BaseCommand {
    static summary = `Select a range of a ${desktopLabels[platform]} element's text`;
    static description = `Select text in a text field or text view by position, in UTF-16 code units as lim ${platform} ax find-text reports them. A zero length places the insertion point there. Selector flags pick the element; without them it is the element with keyboard focus. Follow with lim ${platform} ax replace-text or lim ${platform} type to replace the selection.`;
    static examples = [
      `<%= config.bin %> ${platform} ax select-text 0 5`,
      `<%= config.bin %> ${platform} ax select-text 12 0 ${exampleFlags[platform].id} bodyText`,
    ];

    static args = {
      location: Args.integer({ description: 'Where the range starts, from 0.', required: true, min: 0 }),
      length: Args.integer({ description: 'How many UTF-16 code units it spans.', required: true, min: 0 }),
    };

    static flags = {
      ...BaseCommand.baseFlags,
      id: desktopIdFlag(platform),
      ...desktopSelectorFlags(platform),
    };

    async run(): Promise<void> {
      const { args, flags } = await this.parse(AxSelectText);
      this.setParsedFlags(flags);
      const selector = selectorFromFlags(platform, flags);

      await this.withAuth(async () => {
        const { client } = await this.resolvePlatformClient(platform, flags.id);
        const result = await client.axSelectText(
          { location: args.location, length: args.length },
          Object.keys(selector).length ? selector : undefined,
        );
        this.outputResult(result, describeAxResult('Selected text in', result));
      });
    }
  };
}

export function axReplaceTextCommand(platform: DesktopPlatform): typeof BaseCommand {
  const refuses = platform === 'windows' ? ' A password field refuses it.' : '';
  return class AxReplaceText extends BaseCommand {
    static summary = `Replace a ${desktopLabels[platform]} element's selected text`;
    static description = `Replace the selected text of a text field or text view, or insert at its insertion point, through the accessibility API without key events. Select the text first with lim ${platform} ax select-text. Selector flags pick the element; without them it is the element with keyboard focus. Use lim ${platform} ax set-value to replace the whole value.${refuses}`;
    static examples = [
      `<%= config.bin %> ${platform} ax replace-text "Dear Ana,"`,
      `<%= config.bin %> ${platform} ax replace-text "fixed" ${exampleFlags[platform].id} bodyText --json`,
    ];

    static args = {
      text: Args.string({ description: 'The replacement text.', required: true }),
    };

    static flags = {
      ...BaseCommand.baseFlags,
      id: desktopIdFlag(platform),
      ...desktopSelectorFlags(platform),
    };

    async run(): Promise<void> {
      const { args, flags } = await this.parse(AxReplaceText);
      this.setParsedFlags(flags);
      const selector = selectorFromFlags(platform, flags);

      await this.withAuth(async () => {
        const { client } = await this.resolvePlatformClient(platform, flags.id);
        const result = await client.axReplaceText(
          args.text,
          Object.keys(selector).length ? selector : undefined,
        );
        this.outputResult(result, describeAxResult('Replaced the selected text in', result));
      });
    }
  };
}

export function axFindTextCommand(platform: DesktopPlatform): typeof BaseCommand {
  const refuses = platform === 'windows' ? ' A password field refuses it.' : '';
  return class AxFindText extends BaseCommand {
    static summary = `Find text in a ${desktopLabels[platform]} element's value`;
    static description = `List every occurrence, up to 100, of the text in a text field or text view's value: its location and length in UTF-16 code units, which lim ${platform} ax select-text takes, and its frame in screenshot pixels when the app reports one. Selector flags pick the element; without them it is the element with keyboard focus.${refuses}`;
    static examples = [
      `<%= config.bin %> ${platform} ax find-text "invoice"`,
      `<%= config.bin %> ${platform} ax find-text "TODO" --ignore-case ${exampleFlags[platform].id} bodyText --json`,
    ];

    static args = {
      text: Args.string({ description: 'The text to find.', required: true }),
    };

    static flags = {
      ...BaseCommand.baseFlags,
      id: desktopIdFlag(platform),
      'ignore-case': Flags.boolean({ description: 'Match regardless of case.', default: false }),
      ...desktopSelectorFlags(platform),
    };

    async run(): Promise<void> {
      const { args, flags } = await this.parse(AxFindText);
      this.setParsedFlags(flags);
      const selector = selectorFromFlags(platform, flags);

      await this.withAuth(async () => {
        const { client } = await this.resolvePlatformClient(platform, flags.id);
        const ranges = await client.axFindText(args.text, {
          ...(Object.keys(selector).length && { selector }),
          ...(flags['ignore-case'] && { ignoreCase: true }),
        });
        const lines = ranges.map(({ location, length, frame }) => {
          const at =
            frame ?
              ` at ${Math.round(frame.x)},${Math.round(frame.y)} ${Math.round(frame.width)}x${Math.round(
                frame.height,
              )}`
            : '';
          return `${location} ${length}${at}`;
        });
        this.outputResult(
          { ranges },
          ranges.length ? `location length\n${lines.join('\n')}` : `"${args.text}" not found.`,
        );
      });
    }
  };
}

/** A window frame in pixels of `screenshot()`. */
type Frame = { x: number; y: number; width: number; height: number };

/** Parses "x,y,width,height"; undefined unless all four are numbers and the size is positive. */
export function parseFrame(value: string): Frame | undefined {
  const parts = value.split(',').map((part) => part.trim());
  // Number('') is 0, so an empty component would pass as a number.
  const numbers = parts.map((part) => (part === '' ? NaN : Number(part)));
  if (numbers.length !== 4 || numbers.some((n) => !Number.isFinite(n))) return undefined;
  const [x, y, width, height] = numbers as [number, number, number, number];
  if (width <= 0 || height <= 0) return undefined;
  return { x, y, width, height };
}

export function axWindowFrameCommand(platform: DesktopPlatform): typeof BaseCommand {
  const maximized = platform === 'windows' ? ' A maximized window needs window-state normal first.' : '';
  return class AxWindowFrame extends BaseCommand {
    static summary = `Move and resize a ${desktopLabels[platform]} window`;
    static description = `${findOne(
      platform,
      'window',
    )} and set its position and size, in pixels of lim ${platform} screenshot from the top-left corner. ${exactlyOne}${maximized}`;
    static examples = [
      `<%= config.bin %> ${platform} ax window-frame 0,25,1280,775 ${exampleFlags[platform].type} Window`,
      `<%= config.bin %> ${platform} ax window-frame 100,100,800,600 ${exampleFlags[platform].type} Window ${exampleFlags[platform].windowTitle} "Untitled"`,
    ];

    static args = {
      frame: Args.string({ description: 'The frame, as "x,y,width,height".', required: true }),
    };

    static flags = {
      ...BaseCommand.baseFlags,
      id: desktopIdFlag(platform),
      ...desktopSelectorFlags(platform),
    };

    async run(): Promise<void> {
      const { args, flags } = await this.parse(AxWindowFrame);
      this.setParsedFlags(flags);
      const frame = parseFrame(args.frame);
      if (!frame)
        this.error(
          'The frame must be "x,y,width,height" with a positive width and height, e.g. 0,25,1280,775',
        );
      const selector = selectorFromFlags(platform, flags);
      if (Object.keys(selector).length === 0) this.error(missingSelectorMessage(platform));

      await this.withAuth(async () => {
        const { client } = await this.resolvePlatformClient(platform, flags.id);
        const result = await client.axSetFrame(selector, frame);
        this.outputResult(result, describeAxResult('Moved', result));
      });
    }
  };
}

const windowStateHelp = {
  macos: {
    summary: 'Minimize a macOS window, make it full screen, or restore it',
    states:
      'minimized sends it to the Dock, fullScreen gives it its own space, and normal restores it from either',
    example: 'fullScreen',
  },
  windows: {
    summary: 'Minimize, maximize or restore a Windows window',
    states:
      'minimized sends it to the taskbar, maximized fills the screen, fullScreen does the same as Windows has no full screen an app can be asked for, and normal restores it. Minimized windows stay in the tree',
    example: 'maximized',
  },
} as const;

export function axWindowStateCommand(platform: DesktopPlatform): typeof BaseCommand {
  const help = windowStateHelp[platform];
  return class AxWindowState extends BaseCommand {
    static summary = help.summary;
    static description = `${findOne(platform, 'window')} and set its state: ${help.states}. ${exactlyOne}`;
    static examples = [
      `<%= config.bin %> ${platform} ax window-state ${help.example} ${exampleFlags[platform].type} Window`,
      `<%= config.bin %> ${platform} ax window-state normal ${exampleFlags[platform].type} Window ${exampleFlags[platform].windowTitle} "Untitled"`,
    ];

    static args = {
      state: Args.string({
        description: 'The state to set.',
        required: true,
        options: [...axWindowStates[platform]],
      }),
    };

    static flags = {
      ...BaseCommand.baseFlags,
      id: desktopIdFlag(platform),
      ...desktopSelectorFlags(platform),
    };

    async run(): Promise<void> {
      const { args, flags } = await this.parse(AxWindowState);
      this.setParsedFlags(flags);
      const selector = selectorFromFlags(platform, flags);
      if (Object.keys(selector).length === 0) this.error(missingSelectorMessage(platform));

      await this.withAuth(async () => {
        const { client } = await this.resolvePlatformClient(platform, flags.id);
        // The parser holds the state to the platform's own list.
        const result =
          platform === 'macos' ?
            await (client as MacosClient).axSetWindowState(
              selectorFromFlags('macos', flags),
              args.state as MacosAxWindowState,
            )
          : await (client as WindowsClient).axSetWindowState(
              selectorFromFlags('windows', flags),
              args.state as WindowsAxWindowState,
            );
        this.outputResult(result, describeAxResult(`Set ${args.state} on`, result));
      });
    }
  };
}

/** One item of a menu bar, as both platforms list it. */
type MenuItem = {
  title: string;
  enabled: boolean;
  checked?: boolean;
  shortcut?: string;
  children?: MenuItem[];
};

/** The menu as indented lines, with a checkmark on checked items, shortcuts and a mark on disabled ones. */
export function renderMenu(items: MenuItem[], depth = 0): string {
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

const menuHelp = {
  macos: {
    description:
      'Without titles, list the menu bar of the frontmost app, with each item\'s shortcut, a checkmark on checked items, and whether it is enabled. With titles, press the item at that path, from the menu bar down, without opening the menus; add --list to list the menu at that path instead. Titles match exactly, then regardless of case with "..." equal to "…". A missing title fails with the titles at that level.',
    examples: [
      '<%= config.bin %> macos ax menu',
      '<%= config.bin %> macos ax menu File "Export as PDF..."',
      '<%= config.bin %> macos ax menu File --list',
      '<%= config.bin %> macos ax menu View "Show Path Bar" --bundle-id com.apple.finder',
    ],
    appFlag: 'bundle-id',
    appHelp: "Use this running app's menu bar instead of the frontmost app's.",
  },
  windows: {
    description:
      "Without titles, list the menu bar of the window in front, with each item's shortcut, a checkmark on checked items, and whether it is enabled. Windows builds a submenu only while it is open, so listing opens each menu and closes it again, briefly visible on the screen. With titles, open each menu on the path and press its last item; add --list to list the menu at that path instead. Titles match exactly, then regardless of case, & access keys and a trailing ellipsis. A missing title fails with the titles at that level. Apps with a ribbon or a command bar have no menu bar.",
    examples: [
      '<%= config.bin %> windows ax menu',
      '<%= config.bin %> windows ax menu Format "Word Wrap"',
      '<%= config.bin %> windows ax menu File --list',
      '<%= config.bin %> windows ax menu Format "Font..." --app Notepad',
    ],
    appFlag: 'app',
    appHelp:
      "Use this running app's menu bar instead of the window in front's, named as lim windows launch-app takes it.",
  },
} as const;

export function axMenuCommand(platform: DesktopPlatform): typeof BaseCommand {
  const help = menuHelp[platform];
  return class AxMenu extends BaseCommand {
    static summary = `List or press a ${desktopLabels[platform]} app's menu bar items`;
    static description = help.description;
    static examples = [...help.examples];
    static strict = false;

    static args = {
      titles: Args.string({
        description: 'Menu item titles from the menu bar down, such as File "Save As…".',
      }),
    };

    static flags = {
      ...BaseCommand.baseFlags,
      id: desktopIdFlag(platform),
      list: Flags.boolean({
        description: 'List the menu at the given titles instead of pressing it.',
        default: false,
      }),
      [help.appFlag]: Flags.string({ description: help.appHelp }),
    };

    async run(): Promise<void> {
      const { argv, flags } = await this.parse(AxMenu);
      this.setParsedFlags(flags);
      const titles = argv as string[];
      // The app flag is named for each platform, so its key is not one the parser's type knows.
      const bundleId = (flags as Record<string, unknown>)[help.appFlag] as string | undefined;

      await this.withAuth(async () => {
        const { client } = await this.resolvePlatformClient(platform, flags.id);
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
  };
}

export function axWaitForCommand(platform: DesktopPlatform): typeof BaseCommand {
  return class AxWaitFor extends BaseCommand {
    static summary = `Wait for a ${desktopLabels[platform]} element to appear or go away`;
    static description = `Wait until an element of ${axScope[platform]} matches the selector flags, and print the first match, or with --gone until none does. The instance checks every 250 ms and the command fails with code timeout when --timeout passes first. Unlike the other ax commands, several elements may match.`;
    static examples = [
      `<%= config.bin %> ${platform} ax wait-for ${exampleFlags[platform].type} ${
        platform === 'macos' ? 'Sheet' : 'Window'
      } --timeout 20`,
      `<%= config.bin %> ${platform} ax wait-for --gone ${exampleFlags[platform].labelContains} "Downloading" --timeout 60`,
    ];

    static flags = {
      ...BaseCommand.baseFlags,
      id: desktopIdFlag(platform),
      gone: Flags.boolean({ description: 'Wait until no element matches instead.', default: false }),
      timeout: Flags.integer({
        description: 'Seconds to wait before failing, from 0 to 60.',
        min: 0,
        max: 60,
        default: 10,
      }),
      ...desktopSelectorFlags(platform),
    };

    async run(): Promise<void> {
      const { flags } = await this.parse(AxWaitFor);
      this.setParsedFlags(flags);
      const selector = selectorFromFlags(platform, flags);
      if (Object.keys(selector).length === 0) this.error(missingSelectorMessage(platform));

      await this.withAuth(async () => {
        const { client } = await this.resolvePlatformClient(platform, flags.id);
        const element = await client.axWaitForElement(selector, {
          ...(flags.gone && { gone: true }),
          timeoutMs: flags.timeout * 1000,
        });
        this.outputResult(
          { element },
          element ? JSON.stringify(element, null, 2) : 'No element matches the selector.',
        );
      });
    }
  };
}
