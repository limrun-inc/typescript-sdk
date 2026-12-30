export {};

const sentMessages: Record<string, unknown>[] = [];

// A simulator whose simctl commands exit only when told to stop, like `notifyutil -w`.
jest.mock('ws', () => {
  const { EventEmitter } = require('events');

  class MockWebSocket extends EventEmitter {
    static CONNECTING = 0;
    static OPEN = 1;

    readyState = MockWebSocket.OPEN;

    constructor() {
      super();
      process.nextTick(() => this['emit']('open'));
    }

    send(data: string, callback?: (err?: Error) => void): void {
      const message = JSON.parse(data);
      sentMessages.push(message);
      if (message.type === 'deviceInfo') {
        process.nextTick(() =>
          this['emit'](
            'message',
            Buffer.from(
              JSON.stringify({ type: 'deviceInfoResult', id: message.id, udid: 'u', model: 'iphone' }),
            ),
          ),
        );
      }
      if (message.type === 'simctlTerminate') {
        setTimeout(
          () =>
            this['emit'](
              'message',
              Buffer.from(JSON.stringify({ type: 'simctlStream', id: message.id, exitCode: 143 })),
            ),
          50,
        );
      }
      callback?.();
    }

    ping(): void {}

    close(): void {
      this.readyState = 3;
      this['emit']('close');
    }
  }

  return { WebSocket: MockWebSocket };
});

describe('iOS simctl stop', () => {
  beforeEach(() => {
    sentMessages.length = 0;
  });

  const connect = async () => {
    const { createInstanceClient } = await import('../src/ios-client');
    return createInstanceClient({
      apiUrl: 'https://example.test/v1/ios_123/api',
      token: 'token',
      logLevel: 'none',
    });
  };

  const terminated = () => sentMessages.filter((m) => m['type'] === 'simctlTerminate').map((m) => m['id']);
  const started = () => sentMessages.filter((m) => m['type'] === 'simctl').map((m) => m['id']);

  it('ends the command on the simulator and rejects wait when the signal fires', async () => {
    const client = await connect();
    const controller = new AbortController();
    const result = client
      .simctl(['spawn', 'booted', 'notifyutil', '-w', 'com.example.ready'], { signal: controller.signal })
      .wait();

    controller.abort(new Error('cancelled'));

    await expect(result).rejects.toThrow('cancelled');
    expect(terminated()).toEqual(started());
    client.disconnect();
  });

  it('ends the command on the simulator and rejects wait after a fractional timeoutMs', async () => {
    const client = await connect();
    const result = client
      .simctl(['spawn', 'booted', 'notifyutil', '-w', 'com.example.ready'], { timeoutMs: 10.5 })
      .wait();

    await expect(result).rejects.toMatchObject({ name: 'TimeoutError' });
    expect(terminated()).toEqual(started());
    client.disconnect();
  });

  it('rejects a wait that starts after the timeout', async () => {
    const client = await connect();
    const execution = client.simctl(['spawn', 'booted', 'notifyutil', '-w', 'com.example.ready'], {
      timeoutMs: 10,
    });
    await new Promise((resolve) => execution.once('error', resolve));

    await expect(execution.wait()).rejects.toMatchObject({ name: 'TimeoutError' });
    client.disconnect();
  });

  it('ends a stopped command on the simulator, even when its timeout passes before the exit', async () => {
    const client = await connect();
    const execution = client.simctl(['spawn', 'booted', 'notifyutil', '-w', 'com.example.ready'], {
      timeoutMs: 10,
    });
    const errors: unknown[] = [];
    execution.on('error', (error) => errors.push(error));
    const result = execution.wait();

    execution.stop();

    await expect(result).resolves.toMatchObject({ code: 143 });
    expect(errors).toEqual([]);
    expect(terminated()).toEqual(started());
    client.disconnect();
  });

  it('keeps the connection error when a command that never started is stopped', async () => {
    const client = await connect();
    client.disconnect();
    const execution = client.simctl(['ui', 'booted', 'appearance']);
    const result = execution.wait();

    execution.stop();

    await expect(result).rejects.toThrow('WebSocket is not connected');
  });

  it('sends nothing, and still disconnects on exit, when the signal has already fired', async () => {
    const client = await connect();
    const result = client
      .simctl(['ui', 'booted', 'appearance'], { signal: AbortSignal.abort(), disconnectOnExit: true })
      .wait();

    await expect(result).rejects.toMatchObject({ name: 'AbortError' });
    expect(started()).toEqual([]);
    expect(client.getConnectionState()).toBe('disconnected');
  });
});
