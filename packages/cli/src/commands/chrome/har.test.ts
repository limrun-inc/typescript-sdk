import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Parser } from '@oclif/core';
import ChromeHar from './har';

function setup(argv: string[]) {
  let finishStop!: () => void;
  let streamEnded!: () => void;
  const client = {
    startNetworkCapture: jest.fn().mockResolvedValue('network-1'),
    streamNetworkCapture: jest.fn((handlers: { onError?: (err: Error) => void }) => {
      streamEnded = () => handlers.onError?.(new Error('the capture stopped'));
      return () => {};
    }),
    stopNetworkCapture: jest.fn(() => new Promise<void>((resolve) => (finishStop = resolve))),
  };
  const info = jest.fn();
  const command = Object.assign(Object.create(ChromeHar.prototype), {
    parse: () => Parser.parse(argv, { flags: ChromeHar.flags, args: {} } as never),
    setParsedFlags: jest.fn(),
    withAuth: async (run: () => Promise<void>) => run(),
    resolveChromeClient: async () => ({ client }),
    info,
    warn: jest.fn(),
    error: (message: string) => {
      throw new Error(message);
    },
    outputEvent: jest.fn(),
  });
  return { command, client, info, finishStop: () => finishStop(), streamEnded: () => streamEnded() };
}

const tick = () => new Promise((resolve) => setImmediate(resolve));

describe('chrome har', () => {
  let exit: jest.SpyInstance;
  let stderr: jest.SpyInstance;
  beforeEach(() => {
    exit = jest.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
    stderr = jest.spyOn(process.stderr, 'write').mockImplementation(() => true);
  });
  afterEach(() => {
    exit.mockRestore();
    stderr.mockRestore();
  });

  test('a second Ctrl-C still stops the capture and saves the HAR before quitting', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chrome-har-'));
    const har = path.join(dir, 'capture.har');
    const { command, client, finishStop, streamEnded } = setup(['--har', har]);
    const running = command.run();
    while (client.streamNetworkCapture.mock.calls.length === 0) await tick();

    process.emit('SIGINT');
    process.emit('SIGINT');
    await tick();
    expect(client.stopNetworkCapture).toHaveBeenCalledTimes(1);
    expect(exit).not.toHaveBeenCalled();

    finishStop();
    streamEnded();
    while (exit.mock.calls.length === 0) await tick();
    expect(exit).toHaveBeenCalledWith(130);
    expect(stderr).toHaveBeenCalledWith('Stopped the network capture.\n');
    expect(fs.existsSync(har)).toBe(true);

    await running;
    expect(client.stopNetworkCapture).toHaveBeenCalledTimes(1);
    expect(process.listenerCount('SIGINT')).toBe(0);
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
