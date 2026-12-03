import type { Ios, InstanceClient } from '@limrun/api';
import { describe, expect, it, vi } from 'vitest';
import { androidTools, iosTools } from './index';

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
