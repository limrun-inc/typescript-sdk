import Limrun from '@limrun/api';
import { Parser } from '@oclif/core';
import IosInstallLink from './install-link';

const app = { id: 'asset_01mb132rtyeck8gf3z0f816hvz', name: 'MyApp.ipa' };
const session = {
  id: 'otasession_1',
  installPageUrl: 'https://region.example.test/ios/ota/sessions/otasession_1?k=t',
  statusUrl: 'https://region.example.test/ios/ota/sessions/otasession_1/status?k=t',
  expiresAt: '2026-12-29T18:25:57Z',
};

function setup(argv: string[], registry: Response = Response.json(session, { status: 201 })) {
  const calls: Array<{ path: string; authorization: string | null; body?: unknown }> = [];
  const record = (input: unknown, init?: RequestInit) => {
    const path = new URL(String(input)).pathname;
    calls.push({
      path,
      authorization: new Headers(init?.headers).get('authorization'),
      ...(init?.body ? { body: JSON.parse(init.body as string) } : {}),
    });
    return path;
  };
  const client = new Limrun({
    apiKey: 'lim_test',
    baseURL: 'https://api.example.test',
    maxRetries: 0,
    fetch: async (input, init) => {
      const path = record(input, init);
      if (path === '/v1/access_tokens') return Response.json({ token: 'lim_st_app' });
      return Response.json(
        path === '/v1/assets' ? [{ ...app, id: 'asset_other', name: 'MyApp.ipa.old' }, app] : app,
      );
    },
  });
  jest.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    record(input, init);
    return registry;
  });
  const output = jest.fn();
  const json = jest.fn();
  const command = Object.assign(Object.create(IosInstallLink.prototype), {
    parse: () => Parser.parse(argv, { flags: IosInstallLink.flags, args: IosInstallLink.args }),
    withAuth: async (run: () => Promise<void>) => run(),
    setParsedFlags: jest.fn(),
    error: (message: string) => {
      throw new Error(message);
    },
    output,
    outputResult: (data: unknown, message: string) =>
      argv.includes('--json') ? json(data) : output(message),
  });
  Object.defineProperty(command, 'client', { value: client });
  return { command, calls, output, json };
}

afterEach(() => jest.restoreAllMocks());

test('the link carries a token for this one app that expires with the link', async () => {
  const { command, calls, json } = setup(['MyApp.ipa', '--ttl', '30m', '--open-url', 'myapp://x', '--json']);
  await command.run();
  expect(calls.slice(1)).toEqual([
    {
      path: '/v1/access_tokens',
      authorization: 'Bearer lim_test',
      body: { permissions: ['asset:name/MyApp.ipa:read', 'device:*:install'], ttlSeconds: 1800 },
    },
    {
      path: '/ios/ota/sessions',
      authorization: 'Bearer lim_st_app',
      body: { assetId: app.id, ttlSeconds: 1800, deepLinkOnCompletion: 'myapp://x' },
    },
  ]);
  expect(json).toHaveBeenCalledWith(session);
});

test('an asset ID is looked up directly, and --quiet prints only the link', async () => {
  const { command, calls, output } = setup([app.id, '--quiet']);
  await command.run();
  expect(calls[0]!.path).toBe(`/v1/assets/${app.id}`);
  expect(output).toHaveBeenCalledWith(session.installPageUrl);
});

test('a similar asset name is not installed in place of the one asked for', async () => {
  const { command, calls } = setup(['MyApp']);
  await expect(command.run()).rejects.toThrow('No asset named MyApp.');
  expect(calls).toHaveLength(1);
});

test("the registry's reason for refusing an app reaches the user", async () => {
  const refusal = Response.json({ message: 'simulator builds cannot be installed' }, { status: 400 });
  const { command } = setup(['MyApp.ipa'], refusal);
  await expect(command.run()).rejects.toThrow('simulator builds cannot be installed');
});

test('a longer lifetime than a token can have fails before anything is created', async () => {
  const { command, calls } = setup(['MyApp.ipa', '--ttl', '5h']);
  await expect(command.run()).rejects.toThrow('at most 4h');
  expect(calls).toEqual([]);
});
