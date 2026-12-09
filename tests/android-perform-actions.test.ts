export {};

const sentMessages: Record<string, unknown>[] = [];
let failAt: number | undefined;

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
      if (message.type === 'performActions') {
        // Mirrors the server: one result per action run, stopping at the first failure.
        const actions = message.actions as { type: string }[];
        const ran = failAt === undefined ? actions : actions.slice(0, failAt + 1);
        const results = ran.map((action, i) =>
          i === failAt ?
            {
              type: action.type,
              error: { code: 'invalid_gesture', message: 'no touch is down', retriable: false },
            }
          : { type: action.type, payload: action.type === 'tap' ? { x: 10, y: 20 } : {} },
        );
        process.nextTick(() => {
          this['emit'](
            'message',
            Buffer.from(
              JSON.stringify({
                type: 'performActionsResult',
                id: message.id,
                payload: { results },
                ...(failAt === undefined ?
                  {}
                : {
                    error: {
                      code: 'action_failed',
                      message: `action at ${failAt} failed: no touch is down`,
                      retriable: false,
                    },
                  }),
              }),
            ),
          );
        });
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

describe('Android performActions', () => {
  beforeEach(() => {
    sentMessages.length = 0;
    failAt = undefined;
  });

  async function createClient() {
    const { createInstanceClient } = await import('../src/instance-client');
    return createInstanceClient({
      apiUrl: 'https://example.test/v1/android_123/api',
      token: 'token',
      logLevel: 'none',
    });
  }

  it('sends the actions at the top level and resolves one result per action', async () => {
    const client = await createClient();

    const result = await client.performActions([
      { type: 'touchDown', x: 100, y: 800 },
      { type: 'touchMove', x: 100, y: 300 },
      { type: 'touchUp', x: 100, y: 300 },
      { type: 'tap', x: 10, y: 20 },
    ]);

    const request = sentMessages.find((message) => message['type'] === 'performActions');
    expect(request!['actions']).toEqual([
      { type: 'touchDown', x: 100, y: 800 },
      { type: 'touchMove', x: 100, y: 300 },
      { type: 'touchUp', x: 100, y: 300 },
      { type: 'tap', x: 10, y: 20 },
    ]);
    expect(result.results.map((r) => r.type)).toEqual(['touchDown', 'touchMove', 'touchUp', 'tap']);
    expect(result.results[3]!.payload).toEqual({ x: 10, y: 20 });
    client.disconnect();
  });

  it('rejects with the failing action when the batch stops early', async () => {
    failAt = 0;
    const client = await createClient();

    await expect(
      client.performActions([
        { type: 'touchUp', x: 1, y: 1 },
        { type: 'wait', durationMs: 10 },
      ]),
    ).rejects.toThrow('action at 0 failed: no touch is down');
    client.disconnect();
  });
});
