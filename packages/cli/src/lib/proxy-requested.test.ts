import { proxyMismatch, requestedProxy } from './proxy';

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

describe('--proxy-country', () => {
  test('rides in the proxy value, which an older API refuses', async () => {
    await expect(requestedProxy({ proxy: 'managed', 'proxy-country': 'de' }, none)).resolves.toEqual({
      proxy: 'limrun/residential/DE',
      country: 'DE',
    });
  });

  test.each([
    [{ proxy: 'my-provider', 'proxy-country': 'DE' }, none, 'applies to --proxy managed only'],
    [{ 'proxy-country': 'DE' }, none, 'applies to --proxy managed only'],
    [{ proxy: 'managed', 'proxy-country': 'DE' }, async () => ['managed'], 'your saved proxy'],
    [{ proxy: 'managed', 'proxy-country': 'Germany' }, none, 'two-letter country code'],
  ])('is refused where it would do nothing: %j', async (flags, saved, message) => {
    await expect(requestedProxy(flags, saved)).rejects.toThrow(message);
  });

  test('an instance that exits somewhere else is an error, not a substitute', () => {
    const made = (proxyCountry?: string) => ({
      metadata: { id: 'macos_test' },
      spec: { residentialProxy: true, ...(proxyCountry && { proxyCountry }) },
    });
    expect(proxyMismatch('macos', made('DE'), 'limrun/residential/DE', 'DE')).toBeUndefined();
    expect(proxyMismatch('macos', made('US'), 'limrun/residential/DE', 'DE')).toContain(
      'exits in US, not DE',
    );
    // Not placed yet, so it reports no country: nothing to compare.
    expect(proxyMismatch('macos', made(), 'limrun/residential/DE', 'DE')).toBeUndefined();
    // Automatic takes whatever the region chose.
    expect(proxyMismatch('macos', made('NL'), 'limrun/residential')).toBeUndefined();
  });
});
