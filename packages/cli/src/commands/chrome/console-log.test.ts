import { Parser } from '@oclif/core';
import ChromeConsoleLog from './console-log';

const tick = () => new Promise((resolve) => setImmediate(resolve));

describe('chrome console-log', () => {
  let exit: jest.SpyInstance;
  let stderr: jest.SpyInstance;
  beforeEach(() => {
    exit = jest.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
    stderr = jest.spyOn(process.stderr, 'write').mockImplementation(() => true);
  });
  afterEach(() => {
    exit.mockRestore();
    stderr.mockRestore();
    expect(process.listenerCount('SIGINT')).toBe(0);
  });

  test("quitting leaves another client's capture running and says nothing about stopping it", async () => {
    const client = {
      startAppLogCapture: jest
        .fn()
        .mockRejectedValue(new Error('console log capture applog-1 is already running')),
      streamAppLogCapture: jest.fn(() => () => {}),
      stopAppLogCapture: jest.fn().mockResolvedValue(undefined),
    };
    const warn = jest.fn();
    const command = Object.assign(Object.create(ChromeConsoleLog.prototype), {
      parse: () => Parser.parse(['--follow'], { flags: ChromeConsoleLog.flags, args: {} } as never),
      setParsedFlags: jest.fn(),
      withAuth: async (run: () => Promise<void>) => run(),
      resolveChromeClient: async () => ({ client }),
      warn,
      error: (message: string) => {
        throw new Error(message);
      },
      outputEvent: jest.fn(),
    });
    const running = command.run();
    while (client.streamAppLogCapture.mock.calls.length === 0) await tick();
    expect(warn).toHaveBeenCalledWith('Attaching to the console capture already running.');

    process.emit('SIGINT');
    process.emit('SIGINT');
    while (exit.mock.calls.length === 0) await tick();
    await running;
    expect(exit).toHaveBeenCalledWith(130);
    expect(client.stopAppLogCapture).not.toHaveBeenCalled();
    expect(stderr.mock.calls.flat().join('')).not.toContain('console capture');
  });
});
