import { Parser } from '@oclif/core';
import MacosAxTree from './tree';
import MacosAxFocused from './focused';
import MacosAxTap from './tap';
import MacosAxSetValue from './set-value';
import MacosAxIncrement from './increment';
import MacosAxDecrement from './decrement';
import MacosAxAction from './action';
import MacosAxCustomAction from './custom-action';
import MacosAxFocus from './focus';
import MacosAxSelect from './select';
import MacosAxExpand from './expand';
import MacosAxCollapse from './collapse';
import MacosAxSelectText from './select-text';
import MacosAxReplaceText from './replace-text';
import MacosAxFindText from './find-text';
import MacosAxWindowFrame, { parseFrame } from './window-frame';
import MacosAxSetWindowState from './window-state';
import MacosAxMenu, { renderMenu } from './menu';
import MacosAxWaitFor from './wait-for';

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
    outputResult: jest.fn(),
    outputJson: jest.fn(),
    warn: jest.fn(),
  }) as T & { outputResult: jest.Mock; outputJson: jest.Mock; warn: jest.Mock };
  return { command, client };
}

test('element-tree forwards the idle wait, prints the bare tree, and warns when the screen did not settle', async () => {
  const { command, client } = setup(
    MacosAxTree,
    {},
    { 'visible-only': true, 'wait-for-idle-timeout-ms': 500, json: true },
  );
  await command.run();
  expect(client.readElementTree).toHaveBeenCalledWith(undefined, {
    visibleOnly: true,
    waitForIdleTimeoutMs: 500,
  });
  expect(command.outputJson).toHaveBeenCalledWith(tree);
  expect(command.warn).toHaveBeenCalledWith(expect.stringContaining('still changing after 500 ms'));
});

test('focused-element says when nothing has focus', async () => {
  const { command } = setup(MacosAxFocused, {}, {});
  await command.run();
  expect(command.outputResult).toHaveBeenCalledWith(
    { instanceId: 'macos_test', element: null },
    'No element has focus.',
  );
});

test('tap-element sends the selector and activation', async () => {
  const { command, client } = setup(MacosAxTap, {}, { 'ax-label': 'Save', type: 'Button', activate: 'ax' });
  await command.run();
  expect(client.tapElement).toHaveBeenCalledWith({ AXLabel: 'Save', type: 'Button' }, { activate: 'ax' });
  expect(command.outputResult).toHaveBeenCalledWith(
    { elementLabel: 'Save', elementType: 'Button', method: 'ax' },
    'Element tapped',
  );
});

test('tap-element refuses to run without a selector', async () => {
  const { command, client } = setup(MacosAxTap, {}, {});
  await expect(command.run()).rejects.toThrow('Provide at least one selector flag');
  expect(client.tapElement).not.toHaveBeenCalled();
});

test.each([
  [{ 'ax-unique-id': 'emailField', focused: false }, { AXUniqueId: 'emailField' }],
  [{ focused: true }, undefined],
])('set-text with %j targets %j', async (flags, selector) => {
  const { command, client } = setup(MacosAxSetValue, { text: 'a@example.com' }, flags);
  await command.run();
  expect(client.setElementValue).toHaveBeenCalledWith('a@example.com', selector);
  expect(command.outputResult).toHaveBeenCalledWith({ elementLabel: 'Email' }, 'Text set');
});

test('set-text --focused excludes the selector flags', async () => {
  await expect(
    Parser.parse(['hi', '--focused', '--ax-label', 'Email'], {
      args: MacosAxSetValue.args,
      flags: MacosAxSetValue.flags,
    }),
  ).rejects.toThrow(/cannot also be provided/);
});

test.each([
  [MacosAxIncrement, 'incrementElement', 'Element incremented'],
  [MacosAxDecrement, 'decrementElement', 'Element decremented'],
] as const)('%p steps the element', async (Cmd, method, message) => {
  const { command, client } = setup(Cmd, {}, { 'ax-label': 'Volume' });
  await command.run();
  expect(client[method]).toHaveBeenCalledWith({ AXLabel: 'Volume' });
  expect(command.outputResult).toHaveBeenCalledWith({ elementLabel: 'Volume' }, message);
});

test('action performs a standard action and lists the 11 names in its help', async () => {
  expect(MacosAxAction.args.action.options).toEqual([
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
  const { command, client } = setup(MacosAxAction, { action: 'showMenu' }, { 'ax-label': 'Save' });
  await command.run();
  expect(client.axAction).toHaveBeenCalledWith({ AXLabel: 'Save' }, 'showMenu');
  expect(command.outputResult).toHaveBeenCalledWith(acted, 'Performed showMenu on "Save"');
});

test('action rejects a name outside the standard ones', async () => {
  await expect(
    Parser.parse(['Archive', '--ax-label', 'Row'], { args: MacosAxAction.args, flags: MacosAxAction.flags }),
  ).rejects.toThrow(/Expected Archive to be one of/);
});

test('custom-action passes the app action name', async () => {
  const { command, client } = setup(MacosAxCustomAction, { name: 'Archive' }, { type: 'Row' });
  await command.run();
  expect(client.axCustom).toHaveBeenCalledWith({ type: 'Row' }, 'Archive');
});

test.each([
  [MacosAxFocus, 'axFocus', 'Focused "Save"'],
  [MacosAxExpand, 'axExpand', 'Expanded "Save"'],
  [MacosAxCollapse, 'axCollapse', 'Collapsed the element'],
] as const)('%p acts on the selected element', async (Cmd, method, message) => {
  const { command, client } = setup(Cmd, {}, { 'ax-unique-id': 'x' });
  await command.run();
  expect(client[method]).toHaveBeenCalledWith({ AXUniqueId: 'x' });
  expect(command.outputResult).toHaveBeenCalledWith(expect.anything(), message);
});

test.each([MacosAxFocus, MacosAxSelect, MacosAxWindowFrame, MacosAxSetWindowState, MacosAxWaitFor])(
  '%p refuses to run without a selector',
  async (Cmd) => {
    const { command } = setup(Cmd, { frame: '0,0,10,10', state: 'normal' }, { deselect: false, timeout: 10 });
    await expect(command.run()).rejects.toThrow('Provide at least one selector flag');
  },
);

test.each([
  [false, true, 'Selected "Save"'],
  [true, false, 'Deselected "Save"'],
])('select --deselect=%p sends selected=%p', async (deselect, selected, message) => {
  const { command, client } = setup(MacosAxSelect, {}, { type: 'Row', deselect });
  await command.run();
  expect(client.axSelect).toHaveBeenCalledWith({ type: 'Row' }, selected);
  expect(command.outputResult).toHaveBeenCalledWith(acted, message);
});

test('select-text and replace-text target the focused element without a selector', async () => {
  const selectText = setup(MacosAxSelectText, { location: 2, length: 3 }, {});
  await selectText.command.run();
  expect(selectText.client.axSelectText).toHaveBeenCalledWith({ location: 2, length: 3 }, undefined);

  const replace = setup(MacosAxReplaceText, { text: 'hi' }, { 'ax-unique-id': 'body' });
  await replace.command.run();
  expect(replace.client.axReplaceText).toHaveBeenCalledWith('hi', { AXUniqueId: 'body' });
});

test('find-text prints each range and returns them as JSON', async () => {
  const { command, client } = setup(MacosAxFindText, { text: 'hello' }, { 'ignore-case': true });
  await command.run();
  expect(client.axFindText).toHaveBeenCalledWith('hello', { ignoreCase: true });
  expect(command.outputResult).toHaveBeenCalledWith(
    { ranges: [{ location: 4, length: 5, frame: { x: 10, y: 20, width: 30, height: 12 } }] },
    'location length\n4 5 at 10,20 30x12',
  );
});

test('window-frame parses x,y,width,height', async () => {
  expect(parseFrame('0, 25,1280,775')).toEqual({ x: 0, y: 25, width: 1280, height: 775 });
  expect(parseFrame('0,25,1280')).toBeUndefined();
  expect(parseFrame('0,25,,775')).toBeUndefined();
  expect(parseFrame('0,25,0,775')).toBeUndefined();
  const { command, client } = setup(MacosAxWindowFrame, { frame: '10,20,800,600' }, { type: 'Window' });
  await command.run();
  expect(client.axSetFrame).toHaveBeenCalledWith(
    { type: 'Window' },
    { x: 10, y: 20, width: 800, height: 600 },
  );
});

test('window-state sets the state and offers the three in its help', async () => {
  expect(MacosAxSetWindowState.args.state.options).toEqual(['minimized', 'fullScreen', 'normal']);
  const { command, client } = setup(MacosAxSetWindowState, { state: 'fullScreen' }, { type: 'Window' });
  await command.run();
  expect(client.axSetWindowState).toHaveBeenCalledWith({ type: 'Window' }, 'fullScreen');
});

test('menu without titles lists the menu bar', async () => {
  const { command, client } = setup(MacosAxMenu, {}, { list: false }, []);
  await command.run();
  expect(client.axListMenuItems).toHaveBeenCalledWith({});
  expect(command.outputResult).toHaveBeenCalledWith(
    menu,
    'File\n  Export as PDF…  ⌘⇧E\n  Print…  (disabled)\n  ✓ Show Ruler',
  );
});

test('menu with titles presses the item, and --list lists under it', async () => {
  const press = setup(MacosAxMenu, {}, { list: false, 'bundle-id': 'com.apple.TextEdit' }, [
    'File',
    'Export as PDF...',
  ]);
  await press.command.run();
  expect(press.client.axSelectMenuItem).toHaveBeenCalledWith(['File', 'Export as PDF...'], {
    bundleId: 'com.apple.TextEdit',
  });
  expect(press.command.outputResult).toHaveBeenCalledWith(
    { path: ['File', 'Export as PDF…'], shortcut: '⌘⇧E' },
    'Pressed File > Export as PDF… (⌘⇧E)',
  );

  const list = setup(MacosAxMenu, {}, { list: true }, ['File']);
  await list.command.run();
  expect(list.client.axListMenuItems).toHaveBeenCalledWith({ path: ['File'] });
  expect(list.client.axSelectMenuItem).not.toHaveBeenCalled();
  expect(renderMenu([])).toBe('');
});

test('menu keeps every title in argv, the first included', async () => {
  // oclif also puts the first positional in args.titles; argv still holds all of them.
  const { argv } = await Parser.parse(['File', 'Export as PDF...', '--list'], {
    args: MacosAxMenu.args,
    flags: { list: MacosAxMenu.flags.list },
    strict: MacosAxMenu.strict,
  });
  expect(argv).toEqual(['File', 'Export as PDF...']);
});

test.each([
  [false, save, JSON.stringify(save, null, 2)],
  [true, null, 'No element matches the selector.'],
])('wait-for --gone=%p waits in milliseconds', async (gone, element, message) => {
  const { command, client } = setup(MacosAxWaitFor, {}, { type: 'Sheet', gone, timeout: 20 });
  client.axWaitForElement.mockResolvedValue(element);
  await command.run();
  expect(client.axWaitForElement).toHaveBeenCalledWith(
    { type: 'Sheet' },
    gone ? { gone: true, timeoutMs: 20_000 } : { timeoutMs: 20_000 },
  );
  expect(command.outputResult).toHaveBeenCalledWith({ element }, message);
});
