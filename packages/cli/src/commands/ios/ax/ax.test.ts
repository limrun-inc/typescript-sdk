import { Parser } from '@oclif/core';
import IosAxIncrement from './increment';
import IosAxDecrement from './decrement';
import IosAxAction from './action';
import IosAxCustomAction from './custom-action';
import IosAxScrollPage from './scroll-page';
import IosAxWaitFor from './wait-for';
import { getIosInstanceClient } from '../../../lib/instance-client-factory';

jest.mock('../../../lib/instance-client-factory', () => ({
  ensureDaemonSession: jest.fn(),
  getIosInstanceClient: jest.fn(),
  sendSessionCommand: jest.fn(),
}));

type Command = { run(): Promise<void> };

const row = { type: 'Cell', AXLabel: 'Invoice', custom_actions: ['Delete', 'Archive'] };
const acted = { element: row };

function setup<T extends Command>(
  Cmd: { prototype: T },
  args: Record<string, unknown>,
  flags: Record<string, unknown>,
) {
  const client = {
    incrementElement: jest.fn().mockResolvedValue({ elementLabel: 'Volume' }),
    decrementElement: jest.fn().mockResolvedValue({ elementLabel: 'Volume' }),
    axAction: jest.fn().mockResolvedValue(acted),
    axCustom: jest.fn().mockResolvedValue(acted),
    axScrollPage: jest.fn().mockResolvedValue({}),
    axWaitForElement: jest.fn().mockResolvedValue(row),
  };
  const disconnect = jest.fn();
  jest.mocked(getIosInstanceClient).mockResolvedValue({ client, disconnect } as never);
  const command = Object.assign(Object.create(Cmd.prototype), {
    parse: async () => ({ args, flags }),
    setParsedFlags: jest.fn(),
    withAuth: async (run: () => Promise<void>) => run(),
    resolveIosInstance: () => ({ id: 'ios_test' }),
    outputResult: jest.fn(),
  }) as T & { outputResult: jest.Mock };
  Object.defineProperty(command, 'client', { value: {} });
  return { command, client, disconnect };
}

beforeEach(() => jest.clearAllMocks());

test.each([
  [IosAxIncrement, 'incrementElement', 'Element incremented'],
  [IosAxDecrement, 'decrementElement', 'Element decremented'],
] as const)('%p steps the element and disconnects', async (Cmd, method, message) => {
  const { command, client, disconnect } = setup(Cmd, {}, { 'ax-label': 'Volume' });
  await command.run();
  expect(client[method]).toHaveBeenCalledWith({ AXLabel: 'Volume' });
  expect(command.outputResult).toHaveBeenCalledWith({ elementLabel: 'Volume' }, message);
  expect(disconnect).toHaveBeenCalledTimes(1);
});

test('action offers the iOS actions and performs one', async () => {
  expect(IosAxAction.args.action.options).toEqual([
    'press',
    'increment',
    'decrement',
    'cancel',
    'scrollToVisible',
  ]);
  const { command, client } = setup(IosAxAction, { action: 'cancel' }, { 'ax-label': 'Invoice' });
  await command.run();
  expect(client.axAction).toHaveBeenCalledWith({ AXLabel: 'Invoice' }, 'cancel');
  expect(command.outputResult).toHaveBeenCalledWith(acted, 'Performed cancel on "Invoice"');
});

test('action rejects a macOS-only action', async () => {
  await expect(
    Parser.parse(['showMenu', '--ax-label', 'Row'], { args: IosAxAction.args, flags: IosAxAction.flags }),
  ).rejects.toThrow(/Expected showMenu to be one of/);
});

test('custom-action passes the name', async () => {
  const { command, client } = setup(IosAxCustomAction, { name: 'Archive' }, { 'ax-label-contains': 'Inv' });
  await command.run();
  expect(client.axCustom).toHaveBeenCalledWith({ AXLabelContains: 'Inv' }, 'Archive');
  expect(command.outputResult).toHaveBeenCalledWith(acted, 'Performed Archive on "Invoice"');
});

test('scroll-page scrolls in the given direction', async () => {
  expect(IosAxScrollPage.args.direction.options).toEqual(['up', 'down', 'left', 'right']);
  const { command, client } = setup(IosAxScrollPage, { direction: 'down' }, { type: 'Table' });
  await command.run();
  expect(client.axScrollPage).toHaveBeenCalledWith({ type: 'Table' }, 'down');
  expect(command.outputResult).toHaveBeenCalledWith({}, 'Scrolled down from the element');
});

test.each([
  [false, row, JSON.stringify(row, null, 2)],
  [true, null, 'No element matches the selector.'],
])('wait-for --gone=%p waits in milliseconds', async (gone, element, message) => {
  const { command, client } = setup(IosAxWaitFor, {}, { 'ax-label': 'Welcome', gone, timeout: 20 });
  client.axWaitForElement.mockResolvedValue(element);
  await command.run();
  expect(client.axWaitForElement).toHaveBeenCalledWith(
    { AXLabel: 'Welcome' },
    gone ? { gone: true, timeoutMs: 20_000 } : { timeoutMs: 20_000 },
  );
  expect(command.outputResult).toHaveBeenCalledWith({ element }, message);
});

test.each([IosAxIncrement, IosAxAction, IosAxCustomAction, IosAxScrollPage, IosAxWaitFor])(
  '%p refuses to run without a selector',
  async (Cmd) => {
    const { command } = setup(Cmd, { action: 'press', name: 'Delete', direction: 'up' }, { timeout: 10 });
    await expect(command.run()).rejects.toThrow('Provide at least one iOS selector flag');
    expect(getIosInstanceClient).not.toHaveBeenCalled();
  },
);
