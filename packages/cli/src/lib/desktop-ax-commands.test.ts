import { Parser } from '@oclif/core';
import type { DesktopPlatform } from './desktop-platform';
import {
  axActionCommand,
  axFindTextCommand,
  axFocusedCommand,
  axMenuCommand,
  axReplaceTextCommand,
  axSelectCommand,
  axSelectTextCommand,
  axSelectorActionCommand,
  axSetValueCommand,
  axStepCommand,
  axTapCommand,
  axTreeCommand,
  axWaitForCommand,
  axWindowFrameCommand,
  axWindowStateCommand,
  parseFrame,
  renderMenu,
} from './desktop-ax-commands';
import MacosAxCustomAction from '../commands/macos/ax/custom-action';
import { stubRunMacosCommand } from './macos-command-stub';

type Command = { run(): Promise<void> };

const tree = [{ type: 'Button', AXUniqueId: 'saveButton' }];
const save = { type: 'Button', AXLabel: 'Save' };
const acted = { element: save };
const menu = [
  {
    title: 'File',
    enabled: true,
    children: [
      { title: 'Export as PDF…', enabled: true, shortcut: '⌘⇧E', children: [] },
      { title: 'Print…', enabled: false, children: [] },
      { title: 'Show Ruler', enabled: true, checked: true, children: [] },
    ],
  },
];

function setup<T extends Command>(
  Cmd: { prototype: T },
  args: Record<string, unknown>,
  flags: Record<string, unknown>,
  argv: string[] = [],
) {
  const client = {
    readElementTree: jest.fn().mockResolvedValue({ tree, idle: false }),
    focusedElement: jest.fn().mockResolvedValue({ element: null }),
    tapElement: jest.fn().mockResolvedValue({ elementLabel: 'Save', elementType: 'Button', method: 'ax' }),
    setElementValue: jest.fn().mockResolvedValue({ elementLabel: 'Email' }),
    incrementElement: jest.fn().mockResolvedValue({ elementLabel: 'Volume' }),
    decrementElement: jest.fn().mockResolvedValue({ elementLabel: 'Volume' }),
    axAction: jest.fn().mockResolvedValue(acted),
    axCustom: jest.fn().mockResolvedValue(acted),
    axFocus: jest.fn().mockResolvedValue(acted),
    axSelect: jest.fn().mockResolvedValue(acted),
    axExpand: jest.fn().mockResolvedValue(acted),
    axCollapse: jest.fn().mockResolvedValue({}),
    axSelectText: jest.fn().mockResolvedValue(acted),
    axReplaceText: jest.fn().mockResolvedValue(acted),
    axFindText: jest
      .fn()
      .mockResolvedValue([{ location: 4, length: 5, frame: { x: 10, y: 20, width: 30, height: 12 } }]),
    axSetFrame: jest.fn().mockResolvedValue(acted),
    axSetWindowState: jest.fn().mockResolvedValue(acted),
    axSelectMenuItem: jest.fn().mockResolvedValue({ path: ['File', 'Export as PDF…'], shortcut: '⌘⇧E' }),
    axListMenuItems: jest.fn().mockResolvedValue(menu),
    axWaitForElement: jest.fn().mockResolvedValue(save),
  };
  const command = Object.assign(Object.create(Cmd.prototype), {
    parse: async () => ({ args, flags, argv }),
    setParsedFlags: jest.fn(),
    withAuth: async (run: () => Promise<void>) => run(),
    resolveMacosClient: jest.fn(async () => ({ id: 'macos_test', client })),
    runMacosCommand: stubRunMacosCommand(client),
    resolveWindowsClient: jest.fn(async () => ({ id: 'windows_test', client })),
    outputResult: jest.fn(),
    outputJson: jest.fn(),
    warn: jest.fn(),
  }) as T & {
    outputResult: jest.Mock;
    outputJson: jest.Mock;
    warn: jest.Mock;
    resolveMacosClient: jest.Mock;
    runMacosCommand: jest.Mock;
    resolveWindowsClient: jest.Mock;
  };
  return { command, client };
}

// Windows names its selector flags and keys after UI Automation's properties; macOS keeps the iOS
// names. The shared tests write the macOS names and read them on each platform.
const windowsFlags: Record<string, string> = {
  'ax-unique-id': 'automation-id',
  'ax-label': 'name',
  'ax-label-contains': 'name-contains',
  type: 'control-type',
  title: 'name',
  'title-contains': 'name-contains',
  'ax-value': 'value',
};
const windowsKeys: Record<string, string> = {
  AXUniqueId: 'AutomationId',
  AXLabel: 'Name',
  AXLabelContains: 'NameContains',
  type: 'ControlType',
  title: 'Name',
  titleContains: 'NameContains',
  AXValue: 'Value',
};
const renamed = (names: Record<string, string>, values: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(values).map(([key, value]) => [names[key] ?? key, value]));

describe.each<DesktopPlatform>(['macos', 'windows'])('lim %s ax', (platform) => {
  // A request's flags and the selector it sends, with the platform's names.
  const flagsFor = (flags: Record<string, unknown>) =>
    platform === 'windows' ? renamed(windowsFlags, flags) : flags;
  const keysFor = (selector: Record<string, unknown>) =>
    platform === 'windows' ? renamed(windowsKeys, selector) : selector;
  test('tree forwards the idle wait to the platform instance, prints the bare tree, and warns when the screen did not settle', async () => {
    const { command, client } = setup(
      axTreeCommand(platform),
      {},
      { 'visible-only': true, 'wait-for-idle-timeout-ms': 500, json: true, id: `${platform}_x` },
    );
    await command.run();
    const targeted =
      platform === 'macos' ?
        command.runMacosCommand.mock.calls[0][0]
      : command.resolveWindowsClient.mock.calls[0][0];
    expect(targeted).toBe(`${platform}_x`);
    expect(client.readElementTree).toHaveBeenCalledWith(undefined, {
      visibleOnly: true,
      waitForIdleTimeoutMs: 500,
    });
    expect(command.outputJson).toHaveBeenCalledWith(tree);
    expect(command.warn).toHaveBeenCalledWith(expect.stringContaining('still changing after 500 ms'));
  });

  test('focused says when nothing has focus', async () => {
    const { command } = setup(axFocusedCommand(platform), {}, {});
    await command.run();
    expect(command.outputResult).toHaveBeenCalledWith(
      { instanceId: `${platform}_test`, element: null },
      'No element has focus.',
    );
  });

  test('tap sends the selector and activation', async () => {
    const { command, client } = setup(
      axTapCommand(platform),
      {},
      flagsFor({ 'ax-label': 'Save', type: 'Button', activate: 'ax' }),
    );
    await command.run();
    expect(client.tapElement).toHaveBeenCalledWith(keysFor({ AXLabel: 'Save', type: 'Button' }), {
      activate: 'ax',
    });
    expect(command.outputResult).toHaveBeenCalledWith(
      { elementLabel: 'Save', elementType: 'Button', method: 'ax' },
      'Element tapped',
    );
  });

  test('tap refuses to run without a selector', async () => {
    const { command, client } = setup(axTapCommand(platform), {}, {});
    await expect(command.run()).rejects.toThrow('Provide at least one selector flag');
    expect(client.tapElement).not.toHaveBeenCalled();
  });

  test.each([
    [{ 'ax-unique-id': 'emailField', focused: false }, { AXUniqueId: 'emailField' }],
    [{ focused: true }, undefined],
  ])('set-value with %j targets %j', async (flags, selector) => {
    const { command, client } = setup(
      axSetValueCommand(platform),
      { text: 'a@example.com' },
      flagsFor(flags),
    );
    await command.run();
    expect(client.setElementValue).toHaveBeenCalledWith('a@example.com', selector && keysFor(selector));
    expect(command.outputResult).toHaveBeenCalledWith({ elementLabel: 'Email' }, 'Text set');
  });

  test('set-value --focused excludes the selector flags', async () => {
    const SetValue = axSetValueCommand(platform);
    await expect(
      Parser.parse(['hi', '--focused', platform === 'windows' ? '--name' : '--ax-label', 'Email'], {
        args: SetValue.args,
        flags: SetValue.flags,
      }),
    ).rejects.toThrow(/cannot also be provided/);
  });

  test.each([
    ['increment', 'incrementElement', 'Element incremented'],
    ['decrement', 'decrementElement', 'Element decremented'],
  ] as const)('%s steps the element', async (direction, method, message) => {
    const { command, client } = setup(
      axStepCommand(platform, direction),
      {},
      flagsFor({ 'ax-label': 'Volume' }),
    );
    await command.run();
    expect(client[method]).toHaveBeenCalledWith(keysFor({ AXLabel: 'Volume' }));
    expect(command.outputResult).toHaveBeenCalledWith({ elementLabel: 'Volume' }, message);
  });

  test('action performs the action on the element', async () => {
    const { command, client } = setup(
      axActionCommand(platform),
      { action: 'showMenu' },
      flagsFor({ 'ax-label': 'Save' }),
    );
    await command.run();
    expect(client.axAction).toHaveBeenCalledWith(keysFor({ AXLabel: 'Save' }), 'showMenu');
    expect(command.outputResult).toHaveBeenCalledWith(acted, 'Performed showMenu on "Save"');
  });

  test('action rejects a name outside its list', async () => {
    const Action = axActionCommand(platform);
    await expect(
      Parser.parse(['Archive', '--ax-label', 'Row'], { args: Action.args, flags: Action.flags }),
    ).rejects.toThrow(/Expected Archive to be one of/);
  });

  test.each([
    ['focus', 'axFocus', 'Focused "Save"'],
    ['expand', 'axExpand', 'Expanded "Save"'],
    ['collapse', 'axCollapse', 'Collapsed the element'],
  ] as const)('%s acts on the selected element', async (action, method, message) => {
    const { command, client } = setup(
      axSelectorActionCommand(platform, action),
      {},
      flagsFor({ 'ax-unique-id': 'x' }),
    );
    await command.run();
    expect(client[method]).toHaveBeenCalledWith(keysFor({ AXUniqueId: 'x' }));
    expect(command.outputResult).toHaveBeenCalledWith(expect.anything(), message);
  });

  test.each([
    () => axSelectorActionCommand(platform, 'focus'),
    () => axSelectCommand(platform),
    () => axWindowFrameCommand(platform),
    () => axWindowStateCommand(platform),
    () => axWaitForCommand(platform),
  ])('%p refuses to run without a selector', async (build) => {
    const { command } = setup(
      build(),
      { frame: '0,0,10,10', state: 'normal' },
      { deselect: false, timeout: 10 },
    );
    await expect(command.run()).rejects.toThrow('Provide at least one selector flag');
  });

  test.each([
    [false, true, 'Selected "Save"'],
    [true, false, 'Deselected "Save"'],
  ])('select --deselect=%p sends selected=%p', async (deselect, selected, message) => {
    const { command, client } = setup(axSelectCommand(platform), {}, flagsFor({ type: 'Row', deselect }));
    await command.run();
    expect(client.axSelect).toHaveBeenCalledWith(keysFor({ type: 'Row' }), selected);
    expect(command.outputResult).toHaveBeenCalledWith(acted, message);
  });

  test('select-text and replace-text target the focused element without a selector', async () => {
    const selectText = setup(axSelectTextCommand(platform), { location: 2, length: 3 }, {});
    await selectText.command.run();
    expect(selectText.client.axSelectText).toHaveBeenCalledWith({ location: 2, length: 3 }, undefined);

    const replace = setup(
      axReplaceTextCommand(platform),
      { text: 'hi' },
      flagsFor({ 'ax-unique-id': 'body' }),
    );
    await replace.command.run();
    expect(replace.client.axReplaceText).toHaveBeenCalledWith('hi', keysFor({ AXUniqueId: 'body' }));
  });

  test('find-text prints each range and returns them as JSON', async () => {
    const { command, client } = setup(
      axFindTextCommand(platform),
      { text: 'hello' },
      { 'ignore-case': true },
    );
    await command.run();
    expect(client.axFindText).toHaveBeenCalledWith('hello', { ignoreCase: true });
    expect(command.outputResult).toHaveBeenCalledWith(
      { ranges: [{ location: 4, length: 5, frame: { x: 10, y: 20, width: 30, height: 12 } }] },
      'location length\n4 5 at 10,20 30x12',
    );
  });

  test('window-frame moves the window', async () => {
    const { command, client } = setup(
      axWindowFrameCommand(platform),
      { frame: '10,20,800,600' },
      flagsFor({ type: 'Window' }),
    );
    await command.run();
    expect(client.axSetFrame).toHaveBeenCalledWith(keysFor({ type: 'Window' }), {
      x: 10,
      y: 20,
      width: 800,
      height: 600,
    });
  });

  test('window-state sets the state', async () => {
    const { command, client } = setup(
      axWindowStateCommand(platform),
      { state: 'minimized' },
      flagsFor({ type: 'Window' }),
    );
    await command.run();
    expect(client.axSetWindowState).toHaveBeenCalledWith(keysFor({ type: 'Window' }), 'minimized');
  });

  test('menu without titles lists the menu bar', async () => {
    const { command, client } = setup(axMenuCommand(platform), {}, { list: false }, []);
    await command.run();
    expect(client.axListMenuItems).toHaveBeenCalledWith({});
    expect(command.outputResult).toHaveBeenCalledWith(
      menu,
      'File\n  Export as PDF…  ⌘⇧E\n  Print…  (disabled)\n  ✓ Show Ruler',
    );
  });

  test('menu keeps every title in argv, the first included', async () => {
    // oclif also puts the first positional in args.titles; argv still holds all of them.
    const Menu = axMenuCommand(platform);
    const { argv } = await Parser.parse(['File', 'Export as PDF...', '--list'], {
      args: Menu.args,
      flags: { list: Menu.flags.list },
      strict: Menu.strict,
    });
    expect(argv).toEqual(['File', 'Export as PDF...']);
  });

  test.each([
    [false, save, JSON.stringify(save, null, 2)],
    [true, null, 'No element matches the selector.'],
  ])('wait-for --gone=%p waits in milliseconds', async (gone, element, message) => {
    const { command, client } = setup(
      axWaitForCommand(platform),
      {},
      flagsFor({ type: 'Sheet', gone, timeout: 20 }),
    );
    client.axWaitForElement.mockResolvedValue(element);
    await command.run();
    expect(client.axWaitForElement).toHaveBeenCalledWith(
      keysFor({ type: 'Sheet' }),
      gone ? { gone: true, timeoutMs: 20_000 } : { timeoutMs: 20_000 },
    );
    expect(command.outputResult).toHaveBeenCalledWith({ element }, message);
  });
});

test('macOS action offers the 11 standard actions; Windows only the 6 it answers', () => {
  expect(axActionCommand('macos').args.action.options).toEqual([
    'press',
    'increment',
    'decrement',
    'confirm',
    'cancel',
    'raise',
    'showMenu',
    'pick',
    'scrollToVisible',
    'showAlternateUI',
    'showDefaultUI',
  ]);
  expect(axActionCommand('windows').args.action.options).toEqual([
    'press',
    'increment',
    'decrement',
    'raise',
    'showMenu',
    'scrollToVisible',
  ]);
});

test('window-state offers macOS three states and Windows four', () => {
  expect(axWindowStateCommand('macos').args.state.options).toEqual(['minimized', 'fullScreen', 'normal']);
  expect(axWindowStateCommand('windows').args.state.options).toEqual([
    'minimized',
    'maximized',
    'fullScreen',
    'normal',
  ]);
});

test('menu presses the item at the titles in the app the platform names, and --list lists under it', async () => {
  const mac = setup(axMenuCommand('macos'), {}, { list: false, 'bundle-id': 'com.apple.TextEdit' }, [
    'File',
    'Export as PDF...',
  ]);
  await mac.command.run();
  expect(mac.client.axSelectMenuItem).toHaveBeenCalledWith(['File', 'Export as PDF...'], {
    bundleId: 'com.apple.TextEdit',
  });
  expect(mac.command.outputResult).toHaveBeenCalledWith(
    { path: ['File', 'Export as PDF…'], shortcut: '⌘⇧E' },
    'Pressed File > Export as PDF… (⌘⇧E)',
  );

  const win = setup(axMenuCommand('windows'), {}, { list: true, app: 'Notepad' }, ['Format']);
  await win.command.run();
  expect(win.client.axListMenuItems).toHaveBeenCalledWith({ path: ['Format'], bundleId: 'Notepad' });
  expect(win.client.axSelectMenuItem).not.toHaveBeenCalled();
  expect(renderMenu([])).toBe('');
});

test('window-frame parses x,y,width,height', () => {
  expect(parseFrame('0, 25,1280,775')).toEqual({ x: 0, y: 25, width: 1280, height: 775 });
  expect(parseFrame('0,25,1280')).toBeUndefined();
  expect(parseFrame('0,25,,775')).toBeUndefined();
  expect(parseFrame('0,25,0,775')).toBeUndefined();
});

test('macOS custom-action passes the app action name', async () => {
  const { command, client } = setup(MacosAxCustomAction, { name: 'Archive' }, { type: 'Row' });
  await command.run();
  expect(client.axCustom).toHaveBeenCalledWith({ type: 'Row' }, 'Archive');
});
