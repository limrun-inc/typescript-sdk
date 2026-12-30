import { Parser } from '@oclif/core';
import ProxyCreate from './create';
import ProxyDelete from './delete';
import ProxyList from './list';
import ProxyUpdate from './update';
import { instanceProxyLine } from '../../lib/proxy';

jest.mock('../../lib/backend', () => ({ whoAmI: jest.fn(async () => 'org_1') }));

const residential = {
  id: 'proxy_1',
  name: 'residential',
  url: 'https://gate.example.com:7000',
  username: 'acct-session-{instance}',
  passwordSecret: 'secret_1',
  domains: ['example.com', '*.example.org'],
  createdAt: '2026-12-01T12:00:00Z',
  instances: [{ id: 'android_1', platform: 'android', state: 'ready' }],
};
const org = { organizationId: 'org_1' };

type Command = { flags: object; args: object; prototype: object };

/** Runs a command on the flags its own definition parses from argv, against a fake API. */
async function run(Command: Command, argv: string[], proxies: unknown[] = []) {
  const client = {
    proxies: {
      list: jest.fn(async () => ({ proxies })),
      create: jest.fn(async (_body: unknown, _options: unknown) => residential),
      update: jest.fn(async (_id: string, _body: unknown, _options: unknown) => residential),
      delete: jest.fn(async () => {}),
    },
  };
  const output = jest.fn();
  const table = jest.fn();
  const json = jest.fn();
  const command = Object.assign(Object.create(Command.prototype), {
    parse: () => Parser.parse(argv, { flags: Command.flags, args: Command.args } as never),
    setParsedFlags: jest.fn(),
    withAuth: async (body: () => Promise<void>) => body(),
    output,
    outputTable: table,
    outputJson: json,
    outputResult: (_data: unknown, message: string) => output(message),
    error: (message: string) => {
      throw new Error(message);
    },
  });
  Object.defineProperty(command, 'client', { value: client });
  await (command as { run: () => Promise<void> }).run();
  return { client, output, table, json };
}

const address = ['--url', 'https://gate.example.com:7000'];
const login = ['--username', 'acct-session-{instance}', '--password-secret', 'provider/password'];

describe('proxy create', () => {
  test('sends the address, the username and the password as a secret reference, with the domains', async () => {
    const { client, output } = await run(ProxyCreate, [
      'residential',
      ...address,
      ...login,
      '--domain',
      'Example.com',
      '--domain',
      '*.example.org',
    ]);
    expect(client.proxies.create).toHaveBeenCalledWith(
      {
        name: 'residential',
        url: 'https://gate.example.com:7000',
        username: 'acct-session-{instance}',
        passwordSecret: 'name/provider/password',
        domains: ['example.com', '*.example.org'],
      },
      org,
    );
    expect(output.mock.calls[0][0]).toContain('lim android create --proxy residential');
  });

  test('--all-traffic sends the single domain * and points at macOS', async () => {
    const { client, output } = await run(ProxyCreate, ['everything', ...address, ...login, '--all-traffic']);
    expect(client.proxies.create.mock.calls[0][0]).toMatchObject({ name: 'everything', domains: ['*'] });
    expect(output.mock.calls[0][0]).toContain('lim macos create --proxy everything');
    expect(output.mock.calls[0][0]).toContain('nothing leaves directly');
  });

  test('--username-secret replaces the username and needs no password secret', async () => {
    const { client } = await run(ProxyCreate, [
      'residential',
      ...address,
      '--username-secret',
      'secret_01m7071h5qfavacqmm4mg23x1k',
      '--domain',
      'example.com',
    ]);
    expect(client.proxies.create).toHaveBeenCalledWith(
      {
        name: 'residential',
        url: 'https://gate.example.com:7000',
        usernameSecret: 'secret_01m7071h5qfavacqmm4mg23x1k',
        domains: ['example.com'],
      },
      org,
    );
  });

  test.each([
    ['--all-traffic with --domain', [...login, '--all-traffic', '--domain', 'example.com']],
    ['neither --domain nor --all-traffic', [...login]],
    ['--username with --username-secret', [...login, '--username-secret', 'u', '--domain', 'example.com']],
    ['neither --username nor --username-secret', ['--domain', 'example.com']],
    ['--username without --password-secret', ['--username', 'acct', '--domain', 'example.com']],
    ['a password on the command line', [...login, '--password', 'hunter2', '--domain', 'example.com']],
  ])('refuses %s', async (_case, flags) => {
    const attempt = run(ProxyCreate, ['residential', ...address, ...flags]);
    await expect(attempt).rejects.toThrow();
  });

  test('refuses a literal * as a domain and names --all-traffic', async () => {
    const attempt = run(ProxyCreate, ['residential', ...address, ...login, '--domain', '*']);
    await expect(attempt).rejects.toThrow('pass --all-traffic');
  });

  test.each([
    ['a name the API would refuse', 'My_Proxy', address, 'lowercase letters, digits and dashes'],
    ['plain http', 'residential', ['--url', 'http://gate.example.com:7000'], 'Plain http and SOCKS5'],
    [
      'credentials in the URL',
      'residential',
      ['--url', 'https://u:p@gate.example.com:7000'],
      'must not carry a username or password',
    ],
  ])('refuses %s before calling the API', async (_case, name, url, message) => {
    const attempt = run(ProxyCreate, [name, ...url, ...login, '--domain', 'example.com']);
    await expect(attempt).rejects.toThrow(message);
  });

  test('refuses a host:port route as a domain', async () => {
    const attempt = run(ProxyCreate, ['residential', ...address, ...login, '--domain', 'localhost:3000']);
    await expect(attempt).rejects.toThrow('localhost:3000 is a host:port route');
  });
});

describe('proxy update', () => {
  test('sends only the domains when only the domains change', async () => {
    const { client, output } = await run(
      ProxyUpdate,
      ['residential', '--domain', 'example.net'],
      [residential],
    );
    expect(client.proxies.update).toHaveBeenCalledWith('proxy_1', { domains: ['example.net'] }, org);
    expect(output.mock.calls[0][0]).toContain('removed ones stop working for running instances');
  });

  test('--all-traffic replaces the domains with *', async () => {
    const { client } = await run(ProxyUpdate, ['residential', '--all-traffic'], [residential]);
    expect(client.proxies.update).toHaveBeenCalledWith('proxy_1', { domains: ['*'] }, org);
  });

  test('secrets go as references, next to another port on the same host', async () => {
    const { client } = await run(
      ProxyUpdate,
      [
        'residential',
        '--url',
        'https://gate.example.com:7001',
        '--username-secret',
        'provider/username',
        '--password-secret',
        'name/provider/password',
      ],
      [residential],
    );
    expect(client.proxies.update).toHaveBeenCalledWith(
      'proxy_1',
      {
        url: 'https://gate.example.com:7001',
        usernameSecret: 'name/provider/username',
        passwordSecret: 'name/provider/password',
      },
      org,
    );
  });

  test('a new username goes alone', async () => {
    const { client } = await run(ProxyUpdate, ['residential', '--username', 'acct2'], [residential]);
    expect(client.proxies.update).toHaveBeenCalledWith('proxy_1', { username: 'acct2' }, org);
  });

  test('refuses to move a proxy, and so its saved credentials, to another host', async () => {
    const client = run(
      ProxyUpdate,
      ['residential', '--url', 'https://other.example.net:7000'],
      [residential],
    );
    await expect(client).rejects.toThrow('create a new proxy');
  });

  test.each([
    ['--all-traffic with --domain', ['--all-traffic', '--domain', 'example.com']],
    ['--username with --username-secret', ['--username', 'acct', '--username-secret', 'u']],
    ['a literal * as a domain', ['--domain', '*']],
    ['nothing to change', []],
  ])('refuses %s', async (_case, flags) => {
    await expect(run(ProxyUpdate, ['residential', ...flags], [residential])).rejects.toThrow();
  });

  test('a proxy that does not exist is not updated', async () => {
    const attempt = run(ProxyUpdate, ['missing', '--domain', 'example.net'], [residential]);
    await expect(attempt).rejects.toThrow('Proxy missing does not exist');
  });
});

test('proxy delete removes the proxy the name resolves to', async () => {
  const other = { ...residential, id: 'proxy_2', name: 'other' };
  const { client } = await run(ProxyDelete, ['other'], [residential, other]);
  expect(client.proxies.delete).toHaveBeenCalledWith('proxy_2', org);
});

describe('proxy list', () => {
  const everything = {
    ...residential,
    id: 'proxy_2',
    name: 'everything',
    username: undefined,
    usernameSecret: 'secret_2',
    domains: ['*'],
    instances: [],
  };
  // What a caller who may not change the proxy gets: no username at all.
  const readOnly = { ...residential, id: 'proxy_3', name: 'read-only', username: undefined };

  test('shows the address, the traffic and the instance count, and a username only as far as it was returned', async () => {
    const { table } = await run(ProxyList, [], [residential, everything, readOnly]);
    expect(table).toHaveBeenCalledWith(
      ['Name', 'Address', 'Username', 'Traffic', 'Instances'],
      [
        ['residential', 'gate.example.com:7000', 'acct-session-{instance}', 'example.com *.example.org', '1'],
        ['everything', 'gate.example.com:7000', 'kept in a secret', 'all traffic', '0'],
        ['read-only', 'gate.example.com:7000', '', 'example.com *.example.org', '1'],
      ],
    );
  });

  test('--json prints the API objects as they came', async () => {
    const { json, table } = await run(ProxyList, ['--json'], [residential, everything]);
    expect(json).toHaveBeenCalledWith([residential, everything]);
    expect(table).not.toHaveBeenCalled();
  });
});

test('an instance shows the proxy it recorded, by domains or as all traffic', () => {
  expect(instanceProxyLine({ name: 'residential', domains: ['example.com', '*.example.org'] })).toBe(
    'Proxy: residential (example.com, *.example.org)',
  );
  expect(instanceProxyLine({ name: 'everything', domains: ['*'] })).toBe('Proxy: everything (all traffic)');
});
