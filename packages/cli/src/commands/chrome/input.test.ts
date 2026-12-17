import fs from 'fs';
import os from 'os';
import path from 'path';
import { Parser } from '@oclif/core';
import ChromeScreenshot from './screenshot';
import ChromeTap from './tap';
import ChromeType from './type';
import ChromePressKey from './press-key';
import ChromeScroll from './scroll';
import ChromeDrag from './drag';
import ChromeOpenUrl from './open-url';

type Command = { run(): Promise<void> };

function setup<T extends Command>(
  Cmd: { prototype: T },
  args: Record<string, unknown>,
  flags: Record<string, unknown>,
) {
  const client = {
    screenshot: jest.fn().mockResolvedValue(Buffer.from('jpeg')),
    tap: jest.fn().mockResolvedValue(undefined),
    typeText: jest.fn().mockResolvedValue(undefined),
    pressKey: jest.fn().mockResolvedValue(undefined),
    scroll: jest.fn().mockResolvedValue(undefined),
    drag: jest.fn().mockResolvedValue(undefined),
    openUrl: jest.fn().mockResolvedValue(undefined),
  };
  const resolveChromeClient = jest.fn(async () => ({ id: 'chrome_test', client }));
  const outputResult = jest.fn();
  const command: T = Object.assign(Object.create(Cmd.prototype), {
    parse: async () => ({ args, flags }),
    setParsedFlags: jest.fn(),
    withAuth: async (run: () => Promise<void>) => run(),
    resolveChromeClient,
    outputResult,
  });
  return { command, client, resolveChromeClient, outputResult };
}

test('screenshot writes the JPEG the instance sends', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chrome-screenshot-'));
  const file = path.join(dir, 'screen.jpg');
  try {
    const { command, outputResult } = setup(ChromeScreenshot, { path: file }, {});
    await command.run();
    expect(fs.readFileSync(file, 'utf8')).toBe('jpeg');
    expect(outputResult).toHaveBeenCalledWith({ path: file, bytes: 4 }, `Saved screenshot to ${file}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test.each([
  [false, undefined, 'left'],
  [true, { button: 'right' }, 'right'],
])('tap with --right=%s clicks with %j', async (right, options, button) => {
  const { command, client, outputResult } = setup(ChromeTap, { x: 640, y: 360 }, { right });
  await command.run();
  expect(client.tap).toHaveBeenCalledWith({ x: 640, y: 360 }, options);
  expect(outputResult).toHaveBeenCalledWith(
    { ok: true, instanceId: 'chrome_test', x: 640, y: 360, button },
    'Clicked at (640, 360)',
  );
});

test.each([false, true])('type with --enter=%s presses Enter only when asked', async (enter) => {
  const { command, client, outputResult } = setup(ChromeType, { text: 'hello' }, { enter });
  await command.run();
  expect(client.typeText).toHaveBeenCalledWith('hello');
  expect(client.pressKey.mock.calls).toEqual(enter ? [['enter']] : []);
  expect(outputResult).toHaveBeenCalledWith(
    { ok: true, instanceId: 'chrome_test', characters: 5, enter },
    'Typed 5 characters',
  );
});

test('press-key holds every modifier', async () => {
  const { command, client, outputResult } = setup(
    ChromePressKey,
    { key: 'tab' },
    { modifier: ['control', 'shift'] },
  );
  await command.run();
  expect(client.pressKey).toHaveBeenCalledWith('tab', ['control', 'shift']);
  expect(outputResult).toHaveBeenCalledWith(
    { ok: true, instanceId: 'chrome_test', key: 'tab', modifiers: ['control', 'shift'] },
    'Pressed control+shift+tab',
  );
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

test('drag presses, moves over the duration and releases', async () => {
  const { command, client, outputResult } = setup(
    ChromeDrag,
    {},
    { from: '200,300', to: '600,300', duration: 800 },
  );
  await command.run();
  expect(client.drag).toHaveBeenCalledWith({ x: 200, y: 300 }, { x: 600, y: 300 }, { durationMs: 800 });
  expect(outputResult).toHaveBeenCalledWith(
    { ok: true, instanceId: 'chrome_test', from: [200, 300], to: [600, 300], durationMs: 800 },
    'Dragged from (200, 300) to (600, 300)',
  );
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

test('swipe is the iOS name for drag', () => {
  expect(ChromeDrag.aliases).toContain('chrome:swipe');
});

test('open-url loads the URL in the browser', async () => {
  const { command, client, outputResult } = setup(ChromeOpenUrl, { url: 'https://example.com' }, {});
  await command.run();
  expect(client.openUrl).toHaveBeenCalledWith('https://example.com');
  expect(outputResult).toHaveBeenCalledWith(
    { ok: true, instanceId: 'chrome_test', url: 'https://example.com' },
    'Opened https://example.com',
  );
});
