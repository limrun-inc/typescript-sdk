import ChromeBlocklistAdd from './add';
import ChromeBlocklistRemove from './remove';

function setup(command: typeof ChromeBlocklistAdd | typeof ChromeBlocklistRemove, argv: string[]) {
  const client = {
    getBlockedDomains: jest.fn().mockResolvedValue(['facebook.com', '*.facebook.com']),
    setBlockedDomains: jest.fn().mockImplementation(async (domains: string[]) => domains),
  };
  const resolveChromeClient = jest.fn(async () => ({ id: 'chrome_test', client }));
  const instance = Object.assign(Object.create(command.prototype), {
    parse: async () => ({ argv, flags: {} }),
    setParsedFlags: jest.fn(),
    withAuth: async (run: () => Promise<void>) => run(),
    resolveChromeClient,
    outputResult: jest.fn(),
    error: (message: string): never => {
      throw new Error(message);
    },
  });
  return { instance, client, resolveChromeClient };
}

test.each([
  ['add', ChromeBlocklistAdd, ['Facebook.com', 'x.com'], ['facebook.com', '*.facebook.com', 'x.com']],
  ['remove', ChromeBlocklistRemove, ['facebook.com'], ['*.facebook.com']],
])('%s changes only the named entries of the list the browser holds', async (_, command, argv, want) => {
  const { instance, client } = setup(command, argv);
  await instance.run();
  expect(client.setBlockedDomains).toHaveBeenCalledWith(want);
  expect(instance.outputResult.mock.calls[0][0]).toEqual({
    ok: true,
    instanceId: 'chrome_test',
    domains: want,
  });
});

test.each([ChromeBlocklistAdd, ChromeBlocklistRemove])(
  'refuses an empty request before connecting',
  async (command) => {
    const { instance, resolveChromeClient } = setup(command, []);
    await expect(instance.run()).rejects.toThrow('Name at least one domain');
    expect(resolveChromeClient).not.toHaveBeenCalled();
  },
);
