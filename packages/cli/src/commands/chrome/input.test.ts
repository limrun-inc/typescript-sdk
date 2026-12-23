import { Parser } from '@oclif/core';
import ChromeType from './type';
import ChromePressKey from './press-key';
import ChromeScroll from './scroll';
import ChromeDrag from './drag';

type Command = { run(): Promise<void> };

function setup<T extends Command>(
  Cmd: { prototype: T },
  args: Record<string, unknown>,
  flags: Record<string, unknown>,
) {
  const client = {
    typeText: jest.fn().mockResolvedValue(undefined),
    pressKey: jest.fn().mockResolvedValue(undefined),
    scroll: jest.fn().mockResolvedValue(undefined),
  };
  const resolveChromeClient = jest.fn(async () => ({ id: 'chrome_test', client }));
  const command: T = Object.assign(Object.create(Cmd.prototype), {
    parse: async () => ({ args, flags }),
    setParsedFlags: jest.fn(),
    withAuth: async (run: () => Promise<void>) => run(),
    resolveChromeClient,
    outputResult: jest.fn(),
  });
  return { command, client, resolveChromeClient };
}

test.each([false, true])('type with --enter=%s presses Enter only when asked', async (enter) => {
  const { command, client } = setup(ChromeType, { text: 'hello' }, { enter });
  await command.run();
  expect(client.typeText).toHaveBeenCalledWith('hello');
  expect(client.pressKey.mock.calls).toEqual(enter ? [['enter']] : []);
});

test('press-key accepts only the modifiers the browser knows', async () => {
  await expect(
    Parser.parse(['a', '--modifier', 'command'], { args: ChromePressKey.args, flags: ChromePressKey.flags }),
  ).rejects.toThrow(/Expected --modifier=command to be one of/);
});

test.each([
  ['down', { dy: 300 }],
  ['up', { dy: -300 }],
  ['right', { dx: 300 }],
  ['left', { dx: -300 }],
])('scroll %s moves by %j', async (direction, delta) => {
  const { command, client } = setup(ChromeScroll, { direction }, { amount: 300 });
  await command.run();
  expect(client.scroll).toHaveBeenCalledWith(delta);
});

test('scroll --coordinate scrolls over that point', async () => {
  const { command, client } = setup(
    ChromeScroll,
    { direction: 'down' },
    { amount: 600, coordinate: '640,400' },
  );
  await command.run();
  expect(client.scroll).toHaveBeenCalledWith({ dy: 600, at: { x: 640, y: 400 } });
});

test('drag rejects a malformed point before reaching the instance', async () => {
  const { command, resolveChromeClient } = setup(
    ChromeDrag,
    {},
    { from: '200', to: '600,300', duration: 300 },
  );
  await expect(command.run()).rejects.toThrow(/--from/);
  expect(resolveChromeClient).not.toHaveBeenCalled();
});
