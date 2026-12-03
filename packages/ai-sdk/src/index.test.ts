import type Limrun from '@limrun/api';
import { createInstanceClient, Ios, type InstanceClient } from '@limrun/api';
import { describe, expect, it, vi } from 'vitest';
import { androidTools, iosTools, limrunTools } from './index';

vi.mock('@limrun/api', async (importOriginal) => {
  const api = await importOriginal<typeof import('@limrun/api')>();
  return {
    ...api,
    createInstanceClient: vi.fn(),
    Ios: { ...api.Ios, createInstanceClient: vi.fn() },
  };
});

const call = { toolCallId: 'call-1', messages: [] };

function iosClient() {
  return {
    performActions: vi.fn(async () => ({ results: [] })),
    screenshot: vi.fn(async () => ({ base64: 'aW1n', width: 390, height: 844 })),
    elementTreeRaw: vi.fn(async () => '[{"AXLabel":"Search"}]'),
    listApps: vi.fn(async () => [
      { bundleId: 'com.example', name: 'Example', installType: 'user', icon: 'iVBORw0KGgo' },
    ]),
  } as unknown as Ios.InstanceClient & Record<string, ReturnType<typeof vi.fn>>;
}

function androidClient(dataUri = 'data:image/png;base64,cG5n') {
  return {
    screenshot: vi.fn(async () => ({ dataUri })),
    getElementTree: vi.fn(async () => ({ xml: '<hierarchy/>', nodes: [] })),
    setText: vi.fn(async () => ({ textLength: 5 })),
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

  it('sends the screenshot to the model as an image and the tree as text', async () => {
    const { screenshot } = iosTools(iosClient());
    const output = await screenshot.execute!({}, call);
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
});

describe('limrunTools', () => {
  const ready = (id: string) => ({
    metadata: { id },
    spec: { region: 'eu-north1' },
    status: { state: 'ready', apiUrl: `https://${id}`, token: 'secret' },
  });

  function lim() {
    return {
      iosInstances: {
        create: vi.fn(async () => ready('ios_new')),
        get: vi.fn(async (id: string) => ready(id)),
        delete: vi.fn(async () => {}),
      },
      androidInstances: {
        get: vi.fn(async (id: string) => ready(id)),
        delete: vi.fn(async () => {}),
      },
    };
  }

  it('connects to an existing instance once and drives it without the instanceId', async () => {
    const client = iosClient();
    vi.mocked(Ios.createInstanceClient).mockResolvedValue(client);
    const api = lim();
    const { tools } = limrunTools(api as unknown as Limrun);
    const actions: Ios.PerformAction[] = [{ type: 'wait', durationMs: 10 }];

    await tools.iosPerformActions.execute!({ instanceId: 'ios_a', actions }, call);
    await tools.iosPerformActions.execute!({ instanceId: 'ios_a', actions }, call);

    expect(api.iosInstances.get).toHaveBeenCalledTimes(1);
    expect(Ios.createInstanceClient).toHaveBeenCalledWith({ apiUrl: 'https://ios_a', token: 'secret' });
    expect(client.performActions).toHaveBeenCalledWith(actions);
  });

  it('drives a simulator it created without fetching the instance again', async () => {
    vi.mocked(Ios.createInstanceClient).mockResolvedValue(iosClient());
    const api = lim();
    const { tools } = limrunTools(api as unknown as Limrun);

    const created = await tools.createIosSimulator.execute!({}, call);
    await tools.iosScreenshot.execute!({ instanceId: created.instanceId }, call);

    expect(created).toEqual({ instanceId: 'ios_new', platform: 'ios', state: 'ready', region: 'eu-north1' });
    expect(api.iosInstances.get).not.toHaveBeenCalled();
  });

  it('passes an Android target without the instanceId', async () => {
    const client = androidClient();
    vi.mocked(createInstanceClient).mockResolvedValue(client);
    const { tools } = limrunTools(lim() as unknown as Limrun);

    await tools.androidSetText.execute!({ instanceId: 'android_a', text: 'hi', x: 1, y: 2 }, call);

    expect(client.setText).toHaveBeenCalledWith({ x: 1, y: 2 }, 'hi');
  });

  it('deletes by instance ID prefix and disconnects the open client', async () => {
    const client = { ...androidClient(), disconnect: vi.fn() } as unknown as InstanceClient;
    vi.mocked(createInstanceClient).mockResolvedValue(client);
    const api = lim();
    const { tools } = limrunTools(api as unknown as Limrun);
    await tools.androidScreenshot.execute!({ instanceId: 'android_a' }, call);

    await tools.deleteInstance.execute!({ instanceId: 'android_a' }, call);

    expect(api.androidInstances.delete).toHaveBeenCalledWith('android_a');
    expect(client.disconnect).toHaveBeenCalled();
    await expect(tools.deleteInstance.execute!({ instanceId: 'macos_a' }, call)).rejects.toThrow(
      'not an iOS simulator or Android emulator',
    );
  });
});
