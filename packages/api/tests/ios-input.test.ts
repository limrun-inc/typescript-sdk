const sentMessages: Record<string, unknown>[] = [];
// When > 0, tapElement replies with the server's fail-fast "matched nothing"
// error and decrements; the client-side scroll search retries against this.
let tapElementMissesRemaining = 0;
let deviceModel = 'iphone';
let panelActivity: Array<boolean | undefined> = [false, true];
// Replies the server gives to the element tree, focus and failing-command tests.
let typeTextFailure: Record<string, unknown> | undefined;
const keyboardFrame = { x: 0, y: 546, width: 402, height: 328 };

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

      if (message['type'] === 'setElementValue') {
        process.nextTick(() => {
          this['emit'](
            'message',
            Buffer.from(
              JSON.stringify({
                type: 'setElementValueResult',
                id: message.id,
                elementLabel: 'Field',
              }),
            ),
          );
        });
      } else if (message['type'] === 'deviceInfo') {
        process.nextTick(() => {
          this['emit'](
            'message',
            Buffer.from(
              JSON.stringify({
                type: 'deviceInfoResult',
                id: message.id,
                udid: 'test-udid',
                screenWidth: 390,
                screenHeight: 844,
                model: deviceModel,
              }),
            ),
          );
        });
      } else if (message['type'] === 'getFoldState') {
        process.nextTick(() => {
          this['emit'](
            'message',
            Buffer.from(
              JSON.stringify({
                type: 'foldStateResult',
                id: message.id,
                state: {
                  angleDegrees: 80,
                  orientation: 'portrait',
                  minAngleDegrees: 0,
                  maxAngleDegrees: 180,
                  displays: [
                    {
                      id: 'outer',
                      screenId: 1,
                      trackId: 'video0',
                      width: 1398,
                      height: 2034,
                      scale: 3,
                      orientation: 1,
                      active: panelActivity[0],
                    },
                    {
                      id: 'inner',
                      screenId: 3,
                      trackId: 'duo-inner',
                      width: 2007,
                      height: 2853,
                      scale: 3,
                      orientation: 3,
                      active: panelActivity[1],
                    },
                  ],
                },
              }),
            ),
          );
        });
      } else if (message['type'] === 'typeText') {
        process.nextTick(() => {
          this['emit'](
            'message',
            Buffer.from(JSON.stringify({ type: 'typeTextResult', id: message.id, ...typeTextFailure })),
          );
        });
      } else if (message['type'] === 'elementTree') {
        const xcuitest = message.source === 'xcuitest';
        process.nextTick(() => {
          this['emit'](
            'message',
            Buffer.from(
              JSON.stringify({
                type: 'elementTreeResult',
                id: message.id,
                json: JSON.stringify([{ type: 'Application', AXLabel: 'Probe' }]),
                ...(xcuitest ? { modal: { kind: 'app', label: 'Delete note?' } } : { keyboard: null }),
                ...(message.waitForIdleTimeoutMs ? { idle: true } : {}),
              }),
            ),
          );
        });
      } else if (message['type'] === 'focusedElement') {
        process.nextTick(() => {
          this['emit'](
            'message',
            Buffer.from(
              JSON.stringify({
                type: 'focusedElementResult',
                id: message.id,
                json: null,
                keyboard: { frame: keyboardFrame },
              }),
            ),
          );
        });
      } else if (message['type'] === 'performActions') {
        process.nextTick(() => {
          this['emit'](
            'message',
            Buffer.from(
              JSON.stringify({
                type: 'performActionsResult',
                id: message.id,
                error: 'No focused accessibility element found',
                results: [
                  { type: 'tap' },
                  {
                    type: 'typeText',
                    error: 'No focused accessibility element found',
                    code: 'no_focused_element',
                    written: 'none',
                  },
                ],
              }),
            ),
          );
        });
      } else if (message['type'] === 'tapElement') {
        const miss = tapElementMissesRemaining > 0;
        if (miss) tapElementMissesRemaining -= 1;
        process.nextTick(() => {
          this['emit'](
            'message',
            Buffer.from(
              JSON.stringify(
                miss ?
                  {
                    type: 'tapElementResult',
                    id: message.id,
                    error:
                      'Element for selector matched nothing in the accessibility tree. Fix the selector...',
                  }
                : {
                    type: 'tapElementResult',
                    id: message.id,
                    elementLabel: 'Submit',
                    elementType: 'Button',
                    method: message.activate ?? 'touch',
                  },
              ),
            ),
          );
        });
      } else if (message['type'] === 'axPerform') {
        const row = { type: 'Cell', AXLabel: 'Invoice', custom_actions: ['Delete', 'Archive'] };
        const reply =
          message.action === 'custom' && message.name === 'Pin' ?
            { error: 'The element has no custom action "Pin"', code: 'action_failed' }
          : message.action === 'waitForElement' && message.timeoutMs === 0 ?
            { error: 'Timed out waiting for the element', code: 'timeout' }
          : message.action === 'waitForElement' && message.gone ? { element: null }
          : { element: row };
        process.nextTick(() => {
          this['emit'](
            'message',
            Buffer.from(JSON.stringify({ type: 'axPerformResult', id: message.id, ...reply })),
          );
        });
      } else if (message['type'] === 'scroll') {
        process.nextTick(() => {
          this['emit']('message', Buffer.from(JSON.stringify({ type: 'scrollResult', id: message.id })));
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

async function connect() {
  const { createInstanceClient } = await import('../src/ios-client');
  return createInstanceClient({
    apiUrl: 'https://example.test/v1/ios_123/api',
    token: 'token',
    logLevel: 'none',
  });
}

describe('iOS input serialization', () => {
  beforeEach(() => {
    sentMessages.length = 0;
    tapElementMissesRemaining = 0;
    deviceModel = 'iphone';
    panelActivity = [false, true];
    typeTextFailure = undefined;
  });

  it('scroll-searches the active inner display using its upright height', async () => {
    deviceModel = 'iPhone Duo';
    tapElementMissesRemaining = 1;
    const { createInstanceClient } = await import('../src/ios-client');
    const client = await createInstanceClient({
      apiUrl: 'https://example.test',
      token: 'test',
      logLevel: 'none',
    });
    try {
      await client.tapElement({ AXLabel: 'Submit' }, { scrollSearch: true });
      expect(sentMessages.find((message) => message['type'] === 'scroll')).toMatchObject({
        display: 'inner',
        pixels: 401,
      });
    } finally {
      client.disconnect();
    }
  });

  it.each([
    ['overlapping', [true, true]],
    ['inactive', [false, false]],
    ['unavailable', [undefined, undefined]],
  ] as const)('does not scroll an arbitrary panel when Duo activity is %s', async (_, activity) => {
    deviceModel = 'iPhone Duo';
    panelActivity = [...activity];
    tapElementMissesRemaining = 1;
    const client = await connect();
    try {
      await expect(client.tapElement({ AXLabel: 'Submit' }, { scrollSearch: true })).rejects.toThrow(
        'exactly one active Duo display',
      );
      expect(sentMessages.some((message) => message['type'] === 'scroll')).toBe(false);
    } finally {
      client.disconnect();
    }
  });

  it('serializes typeText with its original payload shape', async () => {
    const client = await connect();
    await client.typeText('hello', true);

    const sent = sentMessages.find((message) => message['type'] === 'typeText');
    expect(sent).toMatchObject({ type: 'typeText', text: 'hello', pressEnter: true });
    expect(sent).not.toHaveProperty('strategy');
    expect(sent).not.toHaveProperty('requireFocus');

    client.disconnect();
  });

  it('sends requireFocus only when explicitly false', async () => {
    const client = await connect();

    await client.typeText('hello', false, { requireFocus: false });
    expect(sentMessages.find((message) => message['type'] === 'typeText')).toMatchObject({
      requireFocus: false,
    });

    sentMessages.length = 0;
    await client.typeText('hello', false, { requireFocus: true });
    expect(sentMessages.find((message) => message['type'] === 'typeText')).not.toHaveProperty('requireFocus');

    client.disconnect();
  });

  it('sends the ax* methods as axPerform actions and reports the element', async () => {
    const { CommandError } = await import('../src/ios-client');
    const client = await connect();
    const row = { type: 'Cell', AXLabel: 'Invoice', custom_actions: ['Delete', 'Archive'] };
    const cell = { AXLabel: 'Invoice' };
    try {
      expect(await client.axPress(cell)).toEqual({ element: row });
      await client.axIncrement(cell);
      await client.axDecrement(cell);
      await client.axCancel(cell);
      await client.axScrollToVisible(cell);
      await client.axAction(cell, 'press');
      expect(await client.axCustom(cell, 'Archive')).toEqual({ element: row });
      await client.axScrollPage({ type: 'Table' }, 'down');
      expect(await client.axWaitForElement(cell)).toEqual(row);
      expect(await client.axWaitForElement(cell, { gone: true, timeoutMs: 2000 })).toBeNull();

      const unknown = await client.axCustom(cell, 'Pin').catch((error) => error);
      expect(unknown).toBeInstanceOf(CommandError);
      expect(unknown).toMatchObject({ code: 'action_failed' });
      await expect(client.axWaitForElement(cell, { timeoutMs: 0 })).rejects.toMatchObject({
        code: 'timeout',
      });

      expect(
        sentMessages.filter((message) => message['type'] === 'axPerform').map(({ id, ...rest }) => rest),
      ).toEqual([
        { type: 'axPerform', action: 'press', selector: cell },
        { type: 'axPerform', action: 'increment', selector: cell },
        { type: 'axPerform', action: 'decrement', selector: cell },
        { type: 'axPerform', action: 'cancel', selector: cell },
        { type: 'axPerform', action: 'scrollToVisible', selector: cell },
        { type: 'axPerform', action: 'press', selector: cell },
        { type: 'axPerform', action: 'custom', selector: cell, name: 'Archive' },
        { type: 'axPerform', action: 'scrollPage', selector: { type: 'Table' }, direction: 'down' },
        { type: 'axPerform', action: 'waitForElement', selector: cell, timeoutMs: 10000 },
        { type: 'axPerform', action: 'waitForElement', selector: cell, gone: true, timeoutMs: 2000 },
        { type: 'axPerform', action: 'custom', selector: cell, name: 'Pin' },
        { type: 'axPerform', action: 'waitForElement', selector: cell, timeoutMs: 0 },
      ]);
    } finally {
      client.disconnect();
    }
  });

  it('targets the focused element when setElementValue is called without a selector', async () => {
    const client = await connect();

    await client.setElementValue('fast text');
    const focusedSent = sentMessages.find((message) => message['type'] === 'setElementValue');
    expect(focusedSent).toMatchObject({ focused: true });
    expect(focusedSent).not.toHaveProperty('selector');

    sentMessages.length = 0;
    await client.setElementValue('fast text', { AXUniqueId: 'field' });
    const selectorSent = sentMessages.find((message) => message['type'] === 'setElementValue');
    expect(selectorSent).toMatchObject({ selector: { AXUniqueId: 'field' } });
    expect(selectorSent).not.toHaveProperty('focused');

    client.disconnect();
  });

  it('serializes tapElement activation and surfaces the method result', async () => {
    const client = await connect();

    const legacy = await client.tapElement({ AXLabel: 'Submit' });
    const legacySent = sentMessages.find((message) => message['type'] === 'tapElement');
    expect(legacySent).not.toHaveProperty('activate');
    expect(legacy.method).toBe('touch');

    sentMessages.length = 0;
    const ax = await client.tapElement({ AXLabel: 'Submit' }, { activate: 'ax' });
    expect(sentMessages.find((message) => message['type'] === 'tapElement')).toMatchObject({
      activate: 'ax',
    });
    expect(ax.method).toBe('ax');

    client.disconnect();
  });

  it('rejects an absent selector immediately without scrollSearch', async () => {
    const client = await connect();
    tapElementMissesRemaining = 99;

    await expect(client.tapElement({ AXLabel: 'Ghost' })).rejects.toThrow(/matched nothing/);
    expect(sentMessages.filter((message) => message['type'] === 'scroll')).toHaveLength(0);

    client.disconnect();
  });

  it('scroll-searches an absent selector client-side until it materializes', async () => {
    const client = await connect();
    // First attempt + two paged attempts miss; the third page hits.
    tapElementMissesRemaining = 3;

    const result = await client.tapElement({ AXLabel: 'Row 900' }, { scrollSearch: true });
    expect(result.elementLabel).toBe('Submit');

    const scrolls = sentMessages.filter((message) => message['type'] === 'scroll');
    const attempts = sentMessages.filter((message) => message['type'] === 'tapElement');
    expect(scrolls).toHaveLength(3);
    expect(attempts).toHaveLength(4);
    // Page size derives from the device info the client caches on connect.
    expect(scrolls[0]).toMatchObject({ direction: 'down', pixels: Math.round(844 * 0.6) });

    client.disconnect();
  });

  it('gives up scroll search after the page budget and says so', async () => {
    const client = await connect();
    tapElementMissesRemaining = 99;

    await expect(client.tapElement({ AXLabel: 'Ghost' }, { scrollSearch: true })).rejects.toThrow(
      /after client-side scroll search/,
    );
    // 3 pages down, 6 back up; one attempt before paging plus one per page.
    expect(sentMessages.filter((message) => message['type'] === 'scroll')).toHaveLength(9);
    expect(sentMessages.filter((message) => message['type'] === 'tapElement')).toHaveLength(10);

    client.disconnect();
  }, 15_000);

  it('stops scroll search when the total timeoutMs budget runs out', async () => {
    const client = await connect();
    tapElementMissesRemaining = 99;

    // The budget covers the first attempt plus roughly one 300ms page; the
    // remaining pages must be skipped instead of running the full sweep.
    await expect(
      client.tapElement({ AXLabel: 'Ghost' }, { scrollSearch: true, timeoutMs: 400 }),
    ).rejects.toThrow(/after client-side scroll search/);
    expect(sentMessages.filter((message) => message['type'] === 'scroll').length).toBeLessThan(5);

    client.disconnect();
  });

  it('serializes scroll coordinates', async () => {
    const client = await connect();
    await client.scroll('down', 300, { coordinate: [120, 500] });

    expect(sentMessages.find((message) => message['type'] === 'scroll')).toMatchObject({
      direction: 'down',
      pixels: 300,
      coordinate: [120, 500],
    });

    client.disconnect();
  });
  it('reads the tree with the keyboard, alert and idle state the server reports', async () => {
    const client = await connect();

    const accessibility = await client.readElementTree(undefined, { waitForIdleTimeoutMs: 2000 });
    expect(sentMessages.find((message) => message['type'] === 'elementTree')).toMatchObject({
      waitForIdleTimeoutMs: 2000,
    });
    expect(accessibility).toEqual({
      tree: [{ type: 'Application', AXLabel: 'Probe' }],
      keyboard: null,
      idle: true,
    });
    expect(accessibility).not.toHaveProperty('modal');

    const xcuitest = await client.readElementTree(undefined, { source: 'xcuitest' });
    expect(sentMessages.filter((message) => message['type'] === 'elementTree')[1]).toMatchObject({
      source: 'xcuitest',
    });
    expect(xcuitest.modal).toEqual({ kind: 'app', label: 'Delete note?' });
    expect(xcuitest).not.toHaveProperty('keyboard');
    expect(xcuitest).not.toHaveProperty('idle');

    expect(await client.elementTree(undefined, { source: 'xcuitest' })).toEqual([
      { type: 'Application', AXLabel: 'Probe' },
    ]);

    client.disconnect();
  });

  it('reports a focused input under the keyboard as a keyboard with no element', async () => {
    const client = await connect();

    expect(await client.focusedElement()).toEqual({ element: null, keyboard: { frame: keyboardFrame } });

    client.disconnect();
  });

  it('rejects failed commands with the code and what was written', async () => {
    const { CommandError } = await import('../src/ios-client');
    const client = await connect();
    typeTextFailure = {
      error: 'No focused accessibility element found',
      code: 'no_focused_element',
      written: 'none',
    };

    const failure = await client.typeText('hello').catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(CommandError);
    expect(failure).toMatchObject({
      message: 'No focused accessibility element found',
      code: 'no_focused_element',
      written: 'none',
    });

    typeTextFailure = { error: 'An older server' };
    const legacy = await client.typeText('hello').catch((error: unknown) => error);
    expect(legacy).toBeInstanceOf(CommandError);
    expect(legacy).toMatchObject({ message: 'An older server', code: undefined, written: undefined });

    client.disconnect();
  });

  it('takes a failed batch code from the action that failed', async () => {
    const client = await connect();

    const failure = await client
      .performActions([
        { type: 'tap', x: 1, y: 2 },
        { type: 'typeText', text: 'hello' },
      ])
      .catch((error: unknown) => error);
    expect(failure).toMatchObject({
      message: 'No focused accessibility element found',
      code: 'no_focused_element',
      written: 'none',
    });

    client.disconnect();
  });
});
