import type Limrun from '@limrun/api';
import { APIError, createInstanceClient, Ios, type InstanceClient } from '@limrun/api';
import { describe, expect, it, vi } from 'vitest';
import type { MacosClient } from '@limrun/api';
import { androidTools, iosTools, limrunTools, macosTools } from './index.js';
import { iosToolDefinitions } from './ios.js';
import { macosToolDefinitions } from './macos.js';

vi.mock('@limrun/api', async (importOriginal) => {
  const api = await importOriginal<typeof import('@limrun/api')>();
  return {
    ...api,
    createInstanceClient: vi.fn(),
    Ios: { ...api.Ios, createInstanceClient: vi.fn() },
  };
});

const call = { toolCallId: 'call-1', messages: [], context: {} };

function iosClient() {
  return {
    performActions: vi.fn(async () => ({ results: [] })),
    screenshot: vi.fn(async () => ({ base64: 'aW1n', width: 390, height: 844 })),
    elementTreeRaw: vi.fn(async () => '[{"AXLabel":"Search"}]'),
    listApps: vi.fn(async () => [
      { bundleId: 'com.example', name: 'Example', installType: 'user', icon: 'iVBORw0KGgo' },
    ]),
    installApp: vi.fn(async () => ({ bundleId: 'com.example', url: '' })),
    getConnectionState: vi.fn(() => 'connected'),
    disconnect: vi.fn(),
  } as unknown as Ios.InstanceClient & Record<string, ReturnType<typeof vi.fn>>;
}

function androidClient(dataUri = 'data:image/png;base64,cG5n') {
  return {
    screenshot: vi.fn(async () => ({ dataUri })),
    getElementTree: vi.fn(async () => ({ xml: '<hierarchy/>', nodes: [] })),
    setText: vi.fn(async () => ({ textLength: 5 })),
    getConnectionState: vi.fn(() => 'connected'),
    installApp: vi.fn(async () => ({ packageName: 'com.example.app' })),
    adbShell: vi.fn(async (command: string) =>
      command === 'pidof' ?
        { stdout: '', stderr: '', exitCode: 1 }
      : { stdout: 'log', stderr: '', exitCode: 0 },
    ),
  } as unknown as InstanceClient & Record<string, ReturnType<typeof vi.fn>>;
}

describe('iosTools', () => {
  it('passes SDK-shaped actions to performActions unchanged', async () => {
    const client = iosClient();
    const actions: Ios.PerformAction[] = [
      { type: 'tapElement', selector: { AXLabel: 'Search' } },
      { type: 'typeText', text: 'limrun', pressEnter: true },
      { type: 'scroll', direction: 'down', pixels: 300 },
    ];
    await iosTools(client).performActions.execute!({ actions }, call);

    expect(client.performActions).toHaveBeenCalledWith(actions);
  });

  it('runs accessibility actions between batches of the other actions, in order', async () => {
    const order: string[] = [];
    const row = { type: 'Cell', AXLabel: 'Invoice' };
    const client = {
      performActions: vi.fn(async (actions: Ios.PerformAction[]) => {
        order.push(...actions.map((action) => action.type));
        return { results: actions.map((action) => ({ type: action.type })) };
      }),
      axAction: vi.fn(async () => (order.push('elementAction'), { element: row })),
      axCustom: vi.fn(async () => (order.push('customElementAction'), {})),
      axScrollPage: vi.fn(async () => (order.push('scrollPage'), {})),
      axWaitForElement: vi.fn(async () => (order.push('waitForElement'), row)),
    } as unknown as Ios.InstanceClient & Record<string, ReturnType<typeof vi.fn>>;
    const result = await iosTools(client).performActions.execute!(
      {
        actions: [
          { type: 'tapElement', selector: { AXLabel: 'Inbox' } },
          { type: 'wait', durationMs: 100 },
          { type: 'waitForElement', selector: row, timeoutMs: 3000 },
          { type: 'customElementAction', selector: row, name: 'Archive' },
          { type: 'scrollPage', selector: { type: 'Table' }, direction: 'down' },
          { type: 'elementAction', selector: row, action: 'cancel' },
          { type: 'typeText', text: 'done' },
        ],
      },
      call,
    );

    expect(order).toEqual([
      'tapElement',
      'wait',
      'waitForElement',
      'customElementAction',
      'scrollPage',
      'elementAction',
      'typeText',
    ]);
    expect(client.performActions).toHaveBeenCalledTimes(2);
    expect(client.axWaitForElement).toHaveBeenCalledWith(row, { timeoutMs: 3000 });
    expect(client.axCustom).toHaveBeenCalledWith(row, 'Archive');
    expect(client.axScrollPage).toHaveBeenCalledWith({ type: 'Table' }, 'down');
    expect(client.axAction).toHaveBeenCalledWith(row, 'cancel');
    expect(result).toEqual({
      results: [
        { type: 'tapElement' },
        { type: 'wait' },
        { type: 'waitForElement', elementLabel: 'Invoice', elementType: 'Cell' },
        { type: 'customElementAction' },
        { type: 'scrollPage' },
        { type: 'elementAction', elementLabel: 'Invoice', elementType: 'Cell' },
        { type: 'typeText' },
      ],
    });
  });

  it('says which accessibility action failed and how far the list got', async () => {
    const client = {
      performActions: vi.fn(async (actions: Ios.PerformAction[]) => ({
        results: actions.map((action) => ({ type: action.type })),
      })),
      axCustom: vi.fn(async () => {
        throw new Error('The element has no custom action "Pin"');
      }),
    } as unknown as Ios.InstanceClient & Record<string, ReturnType<typeof vi.fn>>;
    await expect(
      iosTools(client).performActions.execute!(
        {
          actions: [
            { type: 'tapElement', selector: { AXLabel: 'Inbox' } },
            { type: 'customElementAction', selector: { type: 'Cell' }, name: 'Pin' },
            { type: 'typeText', text: 'never' },
          ],
        },
        call,
      ),
    ).rejects.toThrow(
      'Action 2 of 3 (customElementAction) failed; actions 1 to 1 ran: The element has no custom action "Pin"',
    );
    expect(client.performActions).toHaveBeenCalledTimes(1);
  });

  it('offers the iOS action names as an enum', () => {
    const schema = iosToolDefinitions.performActions.inputSchema;
    const parse = (action: string) =>
      schema.safeParse({ actions: [{ type: 'elementAction', selector: { type: 'Cell' }, action }] }).success;
    expect(parse('cancel')).toBe(true);
    expect(parse('showMenu')).toBe(false);
  });

  it('sends the screenshot to the model as an image and the tree as text', async () => {
    const { screenshot } = iosTools(iosClient());
    const output = (await screenshot.execute!({}, call)) as Exclude<
      Awaited<ReturnType<NonNullable<typeof screenshot.execute>>>,
      AsyncIterable<unknown>
    >;
    const modelOutput = await screenshot.toModelOutput!({ toolCallId: 'call-1', input: {}, output });

    expect(modelOutput).toEqual({
      type: 'content',
      value: [
        {
          type: 'text',
          text: JSON.stringify({ width: 390, height: 844, elementTree: '[{"AXLabel":"Search"}]' }),
        },
        { type: 'file', mediaType: 'image/jpeg', data: { type: 'data', data: 'aW1n' } },
      ],
    });
  });

  it('lists apps without their icons', async () => {
    const result = await iosTools(iosClient()).listApps.execute!({}, call);

    expect(result).toEqual({ apps: [{ bundleId: 'com.example', name: 'Example', installType: 'user' }] });
  });
});

describe('installApp', () => {
  it('installs an https URL as a URL and anything else as an uploaded app name', async () => {
    const client = iosClient();
    const { installApp } = iosTools(client);

    await installApp.execute!({ app: 'https://example.com/app.tar.gz' }, call);
    await installApp.execute!({ app: 'my-app.tar.gz' }, call);

    expect(client.installApp).toHaveBeenNthCalledWith(1, 'https://example.com/app.tar.gz', {});
    expect(client.installApp).toHaveBeenNthCalledWith(2, { assetName: 'my-app.tar.gz' }, {});
  });

  it('refuses a URL that is not https instead of looking it up as an app name', async () => {
    const client = iosClient();

    await expect(
      iosTools(client).installApp.execute!({ app: 'http://example.com/app.tar.gz' }, call),
    ).rejects.toThrow('is not an https URL');
    expect(client.installApp).not.toHaveBeenCalled();
  });
});

describe('androidTools', () => {
  it('types into the focused field when setText has no target', async () => {
    const client = androidClient();
    await androidTools(client).setText.execute!({ text: 'hello' }, call);

    expect(client.setText).toHaveBeenCalledWith(undefined, 'hello');
  });

  it('rejects a screenshot that is not a base64 data URI', async () => {
    const { screenshot } = androidTools(androidClient('https://example.com/shot.png'));

    await expect(screenshot.execute!({}, call)).rejects.toThrow('not a base64 data URI');
  });

  it('refuses to filter logcat by an app that is not running', async () => {
    const client = androidClient();

    await expect(
      androidTools(client).logcat.execute!({ lines: 10, packageName: 'com.example' }, call),
    ).rejects.toThrow('com.example is not running');
    expect(client.adbShell).not.toHaveBeenCalledWith('logcat', expect.anything());
  });
});

describe('macosTools', () => {
  it('sends the screenshot to the model as an image and the tree as text', async () => {
    const client = {
      screenshot: vi.fn(async () => Buffer.from('img')),
      elementTreeRaw: vi.fn(async () => '[{"AXLabel":"Finder"}]'),
    } as unknown as MacosClient;
    const { screenshot } = macosTools(client);
    const output = (await screenshot.execute!({}, call)) as Exclude<
      Awaited<ReturnType<NonNullable<typeof screenshot.execute>>>,
      AsyncIterable<unknown>
    >;
    const modelOutput = await screenshot.toModelOutput!({ toolCallId: 'call-1', input: {}, output });

    expect(modelOutput).toEqual({
      type: 'content',
      value: [
        { type: 'text', text: JSON.stringify({ elementTree: '[{"AXLabel":"Finder"}]' }) },
        { type: 'file', mediaType: 'image/jpeg', data: { type: 'data', data: 'aW1n' } },
      ],
    });
  });

  it('acts on elements by selector', async () => {
    const client = {
      tapElement: vi.fn(async () => ({ elementLabel: 'Save', method: 'click' })),
      incrementElement: vi.fn(async () => ({})),
      decrementElement: vi.fn(async () => ({})),
      setElementValue: vi.fn(async () => ({})),
    } as unknown as MacosClient & Record<string, ReturnType<typeof vi.fn>>;
    const result = await macosTools(client).performActions.execute!(
      {
        actions: [
          { type: 'tapElement', selector: { AXUniqueId: 'saveButton' } },
          { type: 'incrementElement', selector: { AXLabel: 'Volume' } },
          { type: 'decrementElement', selector: { AXLabel: 'Volume' } },
          { type: 'setElementValue', text: 'hi', selector: { type: 'TextField' } },
          { type: 'setElementValue', text: 'there' },
        ],
      },
      call,
    );

    expect(result).toEqual({ completed: 5 });
    expect(client.tapElement).toHaveBeenCalledWith({ AXUniqueId: 'saveButton' });
    expect(client.incrementElement).toHaveBeenCalledWith({ AXLabel: 'Volume' });
    expect(client.decrementElement).toHaveBeenCalledWith({ AXLabel: 'Volume' });
    expect(client.setElementValue).toHaveBeenNthCalledWith(1, 'hi', { type: 'TextField' });
    expect(client.setElementValue).toHaveBeenNthCalledWith(2, 'there', undefined);
  });

  it('performs Accessibility actions, menu items and waits', async () => {
    const methods = [
      'axAction',
      'axCustom',
      'axFocus',
      'axSelect',
      'axExpand',
      'axCollapse',
      'axSelectText',
      'axReplaceText',
      'axSetFrame',
      'axSetWindowState',
      'axSelectMenuItem',
      'axWaitForElement',
    ];
    const client = Object.fromEntries(
      methods.map((name) => [name, vi.fn(async () => ({}))]),
    ) as unknown as MacosClient & Record<string, ReturnType<typeof vi.fn>>;
    const row = { type: 'Row' };
    const window = { type: 'Window' };
    const result = await macosTools(client).performActions.execute!(
      {
        actions: [
          { type: 'elementAction', selector: row, action: 'showMenu' },
          { type: 'customElementAction', selector: row, name: 'Archive' },
          { type: 'focusElement', selector: row },
          { type: 'selectElement', selector: row, selected: false },
          { type: 'expandElement', selector: row },
          { type: 'collapseElement', selector: row },
          { type: 'selectText', location: 0, length: 4 },
          { type: 'replaceSelectedText', text: 'Done', selector: row },
          { type: 'setWindowFrame', selector: window, x: 0, y: 25, width: 800, height: 600 },
          { type: 'setWindowState', selector: window, state: 'minimized' },
          { type: 'selectMenuItem', path: ['File', 'Export as PDF…'], bundleId: 'com.apple.TextEdit' },
          { type: 'waitForElement', selector: row, gone: true, timeoutMs: 3000 },
          { type: 'waitForElement', selector: row },
        ],
      },
      call,
    );

    expect(result).toEqual({ completed: 13 });
    expect(client.axAction).toHaveBeenCalledWith(row, 'showMenu');
    expect(client.axCustom).toHaveBeenCalledWith(row, 'Archive');
    expect(client.axFocus).toHaveBeenCalledWith(row);
    expect(client.axSelect).toHaveBeenCalledWith(row, false);
    expect(client.axExpand).toHaveBeenCalledWith(row);
    expect(client.axCollapse).toHaveBeenCalledWith(row);
    expect(client.axSelectText).toHaveBeenCalledWith({ location: 0, length: 4 }, undefined);
    expect(client.axReplaceText).toHaveBeenCalledWith('Done', row);
    expect(client.axSetFrame).toHaveBeenCalledWith(window, { x: 0, y: 25, width: 800, height: 600 });
    expect(client.axSetWindowState).toHaveBeenCalledWith(window, 'minimized');
    expect(client.axSelectMenuItem).toHaveBeenCalledWith(['File', 'Export as PDF…'], {
      bundleId: 'com.apple.TextEdit',
    });
    expect(client.axWaitForElement).toHaveBeenNthCalledWith(1, row, { gone: true, timeoutMs: 3000 });
    expect(client.axWaitForElement).toHaveBeenNthCalledWith(2, row, {});
  });

  it('offers the standard action names as an enum', () => {
    const schema = macosToolDefinitions.performActions.inputSchema;
    const parse = (action: string) =>
      schema.safeParse({ actions: [{ type: 'elementAction', selector: { type: 'Row' }, action }] }).success;
    expect(parse('scrollToVisible')).toBe(true);
    expect(parse('AXPress')).toBe(false);
  });

  it('stops a batch at the first failing action and says which one', async () => {
    const client = {
      tap: vi.fn(async () => {}),
      typeText: vi.fn(async () => {
        throw new Error('no focus');
      }),
      pressKey: vi.fn(async () => {}),
    } as unknown as MacosClient & Record<string, ReturnType<typeof vi.fn>>;
    const actions = [
      { type: 'click' as const, x: 1, y: 2 },
      { type: 'typeText' as const, text: 'hi' },
      { type: 'pressKey' as const, key: 'enter' },
    ];

    await expect(macosTools(client).performActions.execute!({ actions }, call)).rejects.toThrow(
      'Action 2 of 3 (typeText) failed; actions 1 to 1 ran: no focus',
    );
    expect(client.tap).toHaveBeenCalledWith({ x: 1, y: 2 }, undefined);
    expect(client.pressKey).not.toHaveBeenCalled();
  });

  it('stops a wait when the generation is cancelled', async () => {
    const controller = new AbortController();
    const result = macosTools({} as MacosClient).performActions.execute!(
      { actions: [{ type: 'wait', durationMs: 60_000 }] },
      { ...call, abortSignal: controller.signal },
    ) as Promise<unknown>;
    controller.abort(new Error('cancelled'));

    await expect(result).rejects.toThrow('Action 1 of 1 (wait) failed: cancelled');
  });

  it('kills a running command when the generation is cancelled', async () => {
    let finish!: (result: { exitCode: number }) => void;
    const child = Object.assign(new Promise((resolve) => (finish = resolve)), {
      stdout: { on: vi.fn() },
      stderr: { on: vi.fn() },
      kill: vi.fn(async () => finish({ exitCode: 143 })),
    });
    const client = { run: vi.fn(() => child) } as unknown as MacosClient;
    const controller = new AbortController();

    const result = macosTools(client).run.execute!(
      { command: 'sleep 600', timeoutSeconds: 300 },
      { ...call, abortSignal: controller.signal },
    ) as Promise<unknown>;
    controller.abort(new Error('cancelled'));

    await expect(result).rejects.toThrow('cancelled');
    expect(child.kill).toHaveBeenCalled();
  });
});

describe('iosTools simctl', () => {
  it('stops the command on the simulator when the generation is cancelled', async () => {
    const execution = { wait: vi.fn(() => new Promise(() => {})), stop: vi.fn() };
    const client = { simctl: vi.fn(() => execution) } as unknown as Ios.InstanceClient;
    const controller = new AbortController();

    const result = iosTools(client).simctl.execute!(
      { args: ['spawn', 'booted', 'log', 'stream'], timeoutSeconds: 60 },
      { ...call, abortSignal: controller.signal },
    ) as Promise<unknown>;
    controller.abort(new Error('cancelled'));

    await expect(result).rejects.toThrow('cancelled');
    expect(execution.stop).toHaveBeenCalled();
  });
});

describe('limrunTools', () => {
  type Status = {
    state: string;
    apiUrl?: string;
    token?: string;
    terminationReason?: string;
    errorMessage?: string;
  };
  const ready = (id: string): { metadata: { id: string }; spec: { region: string }; status: Status } => ({
    metadata: { id },
    spec: { region: 'eu-north1' },
    status: { state: 'ready', apiUrl: `https://${id}`, token: 'secret' },
  });

  const page = <T>(...values: T[]) => ({ getPaginatedItems: () => values });
  const apiError = (status: number) => APIError.generate(status, undefined, `HTTP ${status}`, new Headers());
  type Asset = { name: string; platform?: 'ios' | 'android'; signedDownloadUrl?: string; md5?: string };

  function lim() {
    const platform = (created: string) => ({
      create: vi.fn(async () => ready(created)),
      get: vi.fn(async (id: string) => ready(id)),
      delete: vi.fn(async () => {}),
      list: vi.fn(async (): Promise<{ getPaginatedItems(): ReturnType<typeof ready>[] }> => page()),
    });
    return {
      iosInstances: platform('ios_new'),
      androidInstances: platform('android_new'),
      macosInstances: { ...platform('macos_new'), createClient: vi.fn() },
      assets: {
        list: vi.fn(
          async (): Promise<Asset[]> => [
            {
              name: 'my-app.tar.gz',
              platform: 'ios',
              signedDownloadUrl: 'https://signed/my-app',
              md5: 'abc',
            },
          ],
        ),
      },
    };
  }

  const tools = (api: ReturnType<typeof lim>) => limrunTools(api as unknown as Limrun);

  it('connects to an existing instance once and drives it without the instanceId', async () => {
    const client = iosClient();
    vi.mocked(Ios.createInstanceClient).mockResolvedValue(client);
    const api = lim();
    const limrun = tools(api);
    const actions: Ios.PerformAction[] = [{ type: 'wait', durationMs: 10 }];

    await limrun.tools.iosPerformActions.execute!({ instanceId: 'ios_a', actions }, call);
    await limrun.tools.iosPerformActions.execute!({ instanceId: 'ios_a', actions }, call);

    expect(api.iosInstances.get).toHaveBeenCalledTimes(1);
    expect(Ios.createInstanceClient).toHaveBeenCalledWith({ apiUrl: 'https://ios_a', token: 'secret' });
    expect(client.performActions).toHaveBeenCalledWith(actions);
  });

  it('creates a device with apps and drives it without fetching it again', async () => {
    vi.mocked(Ios.createInstanceClient).mockResolvedValue(iosClient());
    const api = lim();
    const { tools: t } = tools(api);

    const created = (await t.createIosSimulator.execute!(
      { apps: ['https://example.com/app.zip', 'my-app.tar.gz'], inactivityTimeout: '10m' },
      call,
    )) as { instanceId: string };
    await t.iosScreenshot.execute!({ instanceId: created.instanceId }, call);

    expect(api.iosInstances.create).toHaveBeenCalledWith({
      wait: true,
      spec: {
        initialAssets: [
          { kind: 'App', source: 'URL', url: 'https://example.com/app.zip' },
          { kind: 'App', source: 'AssetName', assetName: 'my-app.tar.gz' },
        ],
        inactivityTimeout: '10m',
      },
    });
    expect(created).toEqual({ instanceId: 'ios_new', platform: 'ios', state: 'ready', region: 'eu-north1' });
    expect(api.iosInstances.get).not.toHaveBeenCalled();
  });

  it('installs an uploaded app on a running device from a URL signed with the API key', async () => {
    const client = iosClient();
    vi.mocked(Ios.createInstanceClient).mockResolvedValue(client);
    const api = lim();

    await tools(api).tools.iosInstallApp.execute!({ instanceId: 'ios_a', app: 'my-app.tar.gz' }, call);

    expect(api.assets.list).toHaveBeenCalledWith(expect.objectContaining({ nameFilter: 'my-app.tar.gz' }));
    expect(client.installApp).toHaveBeenCalledWith('https://signed/my-app', { md5: 'abc' });
  });

  it('installs the upload built for the device platform when names collide', async () => {
    const client = androidClient();
    vi.mocked(createInstanceClient).mockResolvedValue(client);
    const api = lim();
    api.assets.list.mockResolvedValue([
      // The name filter also matches the App Store app of the same name.
      { name: 'appstore/my-app', platform: 'android', signedDownloadUrl: 'https://signed/store' },
      { name: 'my-app', platform: 'ios', signedDownloadUrl: 'https://signed/ios' },
      { name: 'my-app', platform: 'android', signedDownloadUrl: 'https://signed/android' },
    ]);

    const result = await tools(api).tools.androidInstallApp.execute!(
      { instanceId: 'android_a', app: 'my-app' },
      call,
    );

    expect(client.installApp).toHaveBeenCalledWith('https://signed/android', {});
    expect(result).toEqual({ installed: 'com.example.app' });
  });

  it('passes an Android target without the instanceId', async () => {
    const client = androidClient();
    vi.mocked(createInstanceClient).mockResolvedValue(client);

    await tools(lim()).tools.androidSetText.execute!(
      { instanceId: 'android_a', text: 'hi', x: 1, y: 2 },
      call,
    );

    expect(client.setText).toHaveBeenCalledWith({ x: 1, y: 2 }, 'hi');
  });

  it('rejects an instance of another platform before connecting', async () => {
    const api = lim();

    await expect(tools(api).tools.iosScreenshot.execute!({ instanceId: 'android_a' }, call)).rejects.toThrow(
      'android_a is an Android emulator, not an iOS simulator',
    );
    expect(api.androidInstances.get).not.toHaveBeenCalled();
  });

  it('lists every platform, treats a forbidden macOS list as no machines, and says when it cut the list', async () => {
    const api = lim();
    const many = Array.from({ length: 50 }, (_, i) => ready(`android_${i}`));
    api.iosInstances.list.mockResolvedValue(page(ready('ios_a'), ready('ios_b')));
    api.androidInstances.list.mockResolvedValue(page(...many));
    api.macosInstances.list.mockRejectedValue(apiError(403));

    const { instances, truncated } = (await tools(api).tools.listInstances.execute!({}, call)) as {
      instances: { instanceId: string }[];
      truncated: boolean;
    };

    expect(instances).toHaveLength(52);
    expect(truncated).toBe(true);
  });

  it('gives the model only the chosen platforms and refuses instances of the others', async () => {
    const api = lim();
    const { tools: t } = limrunTools(api as unknown as Limrun, { platforms: ['android'] });
    // @ts-expect-error The iOS tools are left out of the type too.
    expect(t.iosScreenshot).toBeUndefined();

    expect(Object.keys(t).filter((name) => /^(ios|macos)|Ios|Macos/.test(name))).toEqual([]);
    expect(t.createAndroidEmulator).toBeDefined();
    await t.listInstances.execute!({}, call);
    await expect(t.deleteInstance.execute!({ instanceId: 'ios_a' }, call)).rejects.toThrow(
      'ios_a is an iOS simulator, and these tools drive only Android emulators.',
    );
    expect(api.iosInstances.list).not.toHaveBeenCalled();
    expect(api.macosInstances.list).not.toHaveBeenCalled();
    expect(api.iosInstances.delete).not.toHaveBeenCalled();
  });

  it('refuses a platforms list that names no known platform', () => {
    expect(() => limrunTools(lim() as unknown as Limrun, { platforms: [] })).toThrow(
      'platforms must name at least one of ios, android, macos; got [].',
    );
  });

  it('waits for a device that is still starting before connecting to it', async () => {
    vi.useFakeTimers();
    try {
      const client = iosClient();
      vi.mocked(Ios.createInstanceClient).mockResolvedValue(client);
      const api = lim();
      api.iosInstances.get
        .mockResolvedValueOnce({ ...ready('ios_a'), status: { state: 'creating' } })
        .mockResolvedValueOnce(ready('ios_a'));

      const result = tools(api).tools.iosListApps.execute!({ instanceId: 'ios_a' }, call);
      await vi.advanceTimersByTimeAsync(2_000);
      await result;

      expect(api.iosInstances.get).toHaveBeenCalledTimes(2);
      expect(client.listApps).toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('looks a created device up again once its first connection fails', async () => {
    const client = iosClient();
    vi.mocked(Ios.createInstanceClient)
      .mockRejectedValueOnce(new Error('connection refused'))
      .mockResolvedValueOnce(client);
    const api = lim();
    const limrun = tools(api);
    await limrun.tools.createIosSimulator.execute!({}, call);

    await expect(limrun.tools.iosListApps.execute!({ instanceId: 'ios_new' }, call)).rejects.toThrow(
      'connection refused',
    );
    await limrun.tools.iosListApps.execute!({ instanceId: 'ios_new' }, call);

    expect(api.iosInstances.get).toHaveBeenCalledTimes(1);
    expect(client.listApps).toHaveBeenCalled();
  });

  it('stops waiting for a starting device when closed', async () => {
    const api = lim();
    api.iosInstances.get.mockResolvedValue({ ...ready('ios_a'), status: { state: 'creating' } });
    const limrun = tools(api);

    const result = limrun.tools.iosListApps.execute!({ instanceId: 'ios_a' }, call);
    await vi.waitFor(() => expect(api.iosInstances.get).toHaveBeenCalled());
    await limrun.close();

    await expect(result).rejects.toThrow('These Limrun tools are closed.');
    expect(api.iosInstances.get).toHaveBeenCalledTimes(1);
  });

  it('reports why a device failed instead of connecting to it', async () => {
    const api = lim();
    api.iosInstances.get.mockResolvedValue({
      ...ready('ios_a'),
      status: { state: 'terminated', terminationReason: 'CapacityTimeout', errorMessage: 'no capacity' },
    });

    await expect(tools(api).tools.iosListApps.execute!({ instanceId: 'ios_a' }, call)).rejects.toThrow(
      'ios_a is terminated (CapacityTimeout: no capacity). Create a new one.',
    );
  });

  it('deletes by instance ID prefix and disconnects the open client', async () => {
    const client = { ...androidClient(), disconnect: vi.fn() } as unknown as InstanceClient;
    vi.mocked(createInstanceClient).mockResolvedValue(client);
    const api = lim();
    const { tools: t } = tools(api);
    await t.androidScreenshot.execute!({ instanceId: 'android_a' }, call);

    await t.deleteInstance.execute!({ instanceId: 'android_a' }, call);

    expect(api.androidInstances.delete).toHaveBeenCalledWith('android_a');
    expect(client.disconnect).toHaveBeenCalled();
    await expect(t.deleteInstance.execute!({ instanceId: 'xcode_a' }, call)).rejects.toThrow(
      'xcode_a is not an instance ID',
    );
  });

  it('deletes on close only the devices the model created and left running', async () => {
    vi.mocked(Ios.createInstanceClient).mockResolvedValue({ ...iosClient(), disconnect: vi.fn() });
    vi.mocked(createInstanceClient).mockResolvedValue({ ...androidClient(), disconnect: vi.fn() });
    const api = lim();
    api.androidInstances.delete.mockRejectedValue(apiError(404));
    const limrun = tools(api);
    await limrun.tools.createIosSimulator.execute!({}, call);
    await limrun.tools.createAndroidEmulator.execute!({}, call);
    await limrun.tools.iosScreenshot.execute!({ instanceId: 'ios_existing' }, call);
    await limrun.tools.deleteInstance.execute!({ instanceId: 'ios_new' }, call);

    await limrun.close();

    expect(api.iosInstances.delete).toHaveBeenCalledTimes(1);
    expect(api.androidInstances.delete).toHaveBeenCalledWith('android_new');
  });

  it('deletes every leftover device on close and names each one it could not delete', async () => {
    const api = lim();
    api.iosInstances.delete.mockRejectedValue(apiError(500));
    api.androidInstances.delete.mockRejectedValue(apiError(503));
    const limrun = tools(api);
    await limrun.tools.createIosSimulator.execute!({}, call);
    await limrun.tools.createAndroidEmulator.execute!({}, call);
    await limrun.tools.createMacosInstance.execute!({}, call);

    await expect(limrun.close()).rejects.toThrow('Could not delete ios_new, android_new.');
    expect(api.macosInstances.delete).toHaveBeenCalledWith('macos_new');
  });

  it('replaces a connection that has given up reconnecting', async () => {
    const dead = iosClient();
    vi.mocked(dead.getConnectionState).mockReturnValue('disconnected');
    const live = iosClient();
    vi.mocked(Ios.createInstanceClient).mockResolvedValueOnce(dead).mockResolvedValueOnce(live);
    const { tools: t } = tools(lim());

    await t.iosListApps.execute!({ instanceId: 'ios_a' }, call);
    await t.iosListApps.execute!({ instanceId: 'ios_a' }, call);

    expect(dead.disconnect).toHaveBeenCalled();
    expect(live.listApps).toHaveBeenCalledTimes(1);
  });

  it('opens no new connection for a call that was waiting when close ran', async () => {
    const dead = iosClient();
    vi.mocked(dead.getConnectionState).mockReturnValue('disconnected');
    let opened!: () => void;
    vi.mocked(Ios.createInstanceClient)
      .mockReset()
      .mockReturnValueOnce(new Promise((resolve) => (opened = () => resolve(dead))));
    const limrun = tools(lim());

    const first = limrun.tools.iosListApps.execute!({ instanceId: 'ios_a' }, call) as Promise<unknown>;
    first.catch(() => {});
    await vi.waitFor(() => expect(Ios.createInstanceClient).toHaveBeenCalled());
    const waiting = limrun.tools.iosListApps.execute!({ instanceId: 'ios_a' }, call);
    const closing = limrun.close();
    opened();

    await expect(waiting).rejects.toThrow('These Limrun tools are closed.');
    await closing;
    expect(Ios.createInstanceClient).toHaveBeenCalledTimes(1);
  });

  it('deletes a device whose create finishes after close', async () => {
    const api = lim();
    let finish!: () => void;
    api.iosInstances.create.mockReturnValue(
      new Promise((resolve) => (finish = () => resolve(ready('ios_late')))),
    );
    const limrun = tools(api);

    const creating = limrun.tools.createIosSimulator.execute!({}, call);
    await limrun.close();
    finish();

    await expect(creating).rejects.toThrow('closed while the device was being created');
    expect(api.iosInstances.delete).toHaveBeenCalledWith('ios_late');
  });
});
