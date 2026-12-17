import { requestedProxy } from './proxy';

const none = async () => [];
const failing = async (): Promise<string[]> => {
  throw new Error('proxy:*:read is missing');
};

describe('what --proxy and --residential-proxy send', () => {
  test('managed is the proxy Limrun runs, sent as the value an older API refuses', async () => {
    await expect(requestedProxy({ proxy: 'managed' }, none)).resolves.toEqual({
      proxy: 'limrun/residential',
    });
    await expect(requestedProxy({ 'residential-proxy': true }, failing)).resolves.toEqual({
      proxy: 'limrun/residential',
    });
  });

  // The word meant nothing before, so an organization may already have a proxy of that name.
  test('a saved proxy named managed keeps the name, and the caller is told', async () => {
    const requested = await requestedProxy({ proxy: 'managed' }, async () => ['other', 'managed']);
    expect(requested.proxy).toBe('managed');
    expect(requested.note).toContain('--residential-proxy');
  });

  test('when the saved proxies cannot be read, managed is not guessed either way', async () => {
    await expect(requestedProxy({ proxy: 'managed' }, failing)).rejects.toThrow('proxy:*:read is missing');
  });

  test('any other name is sent as it is, without reading the saved proxies', async () => {
    await expect(requestedProxy({ proxy: 'my-provider' }, failing)).resolves.toEqual({
      proxy: 'my-provider',
    });
    await expect(requestedProxy({}, failing)).resolves.toEqual({});
  });
});
