import { Parser } from '@oclif/core';
import MacosElementTree from './element-tree';
import MacosFocusedElement from './focused-element';
import MacosTapElement from './tap-element';
import MacosSetText from './set-text';
import MacosIncrementElement from './increment-element';
import MacosDecrementElement from './decrement-element';

type Command = { run(): Promise<void> };

const tree = [{ type: 'Button', AXUniqueId: 'saveButton' }];

function setup<T extends Command>(
  Cmd: { prototype: T },
  args: Record<string, unknown>,
  flags: Record<string, unknown>,
) {
  const client = {
    readElementTree: jest.fn().mockResolvedValue({ tree, idle: false }),
    focusedElement: jest.fn().mockResolvedValue({ element: null }),
    tapElement: jest.fn().mockResolvedValue({ elementLabel: 'Save', elementType: 'Button', method: 'ax' }),
    setElementValue: jest.fn().mockResolvedValue({ elementLabel: 'Email' }),
    incrementElement: jest.fn().mockResolvedValue({ elementLabel: 'Volume' }),
    decrementElement: jest.fn().mockResolvedValue({ elementLabel: 'Volume' }),
  };
  const command = Object.assign(Object.create(Cmd.prototype), {
    parse: async () => ({ args, flags }),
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
    MacosElementTree,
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
  const { command } = setup(MacosFocusedElement, {}, {});
  await command.run();
  expect(command.outputResult).toHaveBeenCalledWith(
    { instanceId: 'macos_test', element: null },
    'No element has focus.',
  );
});

test('tap-element sends the selector and activation', async () => {
  const { command, client } = setup(
    MacosTapElement,
    {},
    { 'ax-label': 'Save', type: 'Button', activate: 'ax' },
  );
  await command.run();
  expect(client.tapElement).toHaveBeenCalledWith({ AXLabel: 'Save', type: 'Button' }, { activate: 'ax' });
  expect(command.outputResult).toHaveBeenCalledWith(
    { elementLabel: 'Save', elementType: 'Button', method: 'ax' },
    'Element tapped',
  );
});

test('tap-element refuses to run without a selector', async () => {
  const { command, client } = setup(MacosTapElement, {}, {});
  await expect(command.run()).rejects.toThrow('Provide at least one selector flag');
  expect(client.tapElement).not.toHaveBeenCalled();
});

test.each([
  [{ 'ax-unique-id': 'emailField', focused: false }, { AXUniqueId: 'emailField' }],
  [{ focused: true }, undefined],
])('set-text with %j targets %j', async (flags, selector) => {
  const { command, client } = setup(MacosSetText, { text: 'a@example.com' }, flags);
  await command.run();
  expect(client.setElementValue).toHaveBeenCalledWith('a@example.com', selector);
  expect(command.outputResult).toHaveBeenCalledWith({ elementLabel: 'Email' }, 'Text set');
});

test('set-text --focused excludes the selector flags', async () => {
  await expect(
    Parser.parse(['hi', '--focused', '--ax-label', 'Email'], {
      args: MacosSetText.args,
      flags: MacosSetText.flags,
    }),
  ).rejects.toThrow(/cannot also be provided/);
});

test.each([
  [MacosIncrementElement, 'incrementElement', 'Element incremented'],
  [MacosDecrementElement, 'decrementElement', 'Element decremented'],
] as const)('%p steps the element', async (Cmd, method, message) => {
  const { command, client } = setup(Cmd, {}, { 'ax-label': 'Volume' });
  await command.run();
  expect(client[method]).toHaveBeenCalledWith({ AXLabel: 'Volume' });
  expect(command.outputResult).toHaveBeenCalledWith({ elementLabel: 'Volume' }, message);
});
