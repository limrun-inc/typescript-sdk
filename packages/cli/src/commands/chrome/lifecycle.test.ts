import fs from 'fs';
import os from 'os';
import path from 'path';
import { Parser } from '@oclif/core';
import Limrun from '@limrun/api';
import ChromeCreate from './create';
import ChromeDelete from './delete';
import ChromeGet from './get';
import ChromeList from './list';
import { openInBrowser } from '../../lib/browser';
import { clearLastInstanceId, loadLastChromeInstance, registerCreatedInstance } from '../../lib/config';

jest.mock('../../lib/browser', () => ({ openInBrowser: jest.fn().mockResolvedValue(true) }));
jest.mock('../../lib/config', () => ({
  ...jest.requireActual('../../lib/config'),
  registerCreatedInstance: jest.fn(),
  clearLastInstanceId: jest.fn(),
  loadLastChromeInstance: jest.fn(() => null),
}));

const ID = 'chrome_euc_01m02anjqredzr42pcn8s8jx90';
const CDP_URL = `wss://node.example.test/v1/${ID}/cdp`;
const CONSOLE_URL = `https://console.example.test/stream/${ID}`;
const instance = {
  metadata: { id: ID, displayName: 'checkout-test', organizationId: 'org_test', createdAt: '2026-12-15' },
  spec: { region: 'eu-example1', inactivityTimeout: '10m' },
  status: {
    state: 'ready',
    apiUrl: `https://node.example.test/v1/${ID}`,
    endpointWebSocketUrl: `wss://node.example.test/v1/${ID}/endpointWebSocket`,
    token: 'lim_instance_token',
    streamToken: 'lim_stream_token',
  },
};

type Command = typeof ChromeCreate | typeof ChromeList | typeof ChromeGet | typeof ChromeDelete;

function setup(Command: Command, argv: string[], respond: () => Response = () => Response.json(instance)) {
  const calls: Array<{ method: string; path: string; query: Record<string, string>; body?: unknown }> = [];
  const client = new Limrun({
    apiKey: 'lim_test',
    baseURL: 'https://api.example.test',
    maxRetries: 0,
    fetch: async (input, init) => {
      const url = new URL(input.toString());
      calls.push({
        method: init?.method ?? 'GET',
        path: url.pathname,
        query: Object.fromEntries(url.searchParams),
        ...(init?.body ? { body: JSON.parse(init.body as string) } : {}),
      });
      return respond();
    },
  });
  const output = jest.fn();
  const json = jest.fn();
  const table = jest.fn();
  const listFallback = jest.fn();
  const command = Object.assign(Object.create(Command.prototype), {
    // The four commands declare different flags, which Parser.parse cannot type as one union.
    parse: () => Parser.parse(argv, { flags: Command.flags, args: Command.args } as never),
    withAuth: async (run: () => Promise<void>) => run(),
    info: jest.fn(),
    shouldSuppressInfo: () => argv.includes('--json'),
    consoleStreamUrl: (id: string) => `https://console.example.test/stream/${id}`,
    output,
    outputJson: json,
    outputTable: table,
    runListFallback: listFallback,
  });
  Object.defineProperty(command, 'client', { value: client });
  return { command, calls, output, json, table, listFallback };
}

const printed = (output: jest.Mock) => output.mock.calls.map(([line]) => line as string);

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(loadLastChromeInstance).mockReturnValue(null);
});

describe('chrome create', () => {
  test('opts into CAPTCHA solving explicitly', async () => {
    const { command, calls } = setup(ChromeCreate, ['--solve-captchas', '--no-open']);
    await command.run();
    expect(calls[0]?.body).toEqual({ spec: { role: { permissions: [] }, solveCaptchas: true } });
  });

  test('waits for a browser with no delegated permissions and prints how to drive it', async () => {
    const { command, calls, output } = setup(ChromeCreate, []);
    await command.run();
    expect(calls).toEqual([
      {
        method: 'POST',
        path: '/v1/chrome_instances',
        query: { wait: 'true' },
        body: { spec: { role: { permissions: [] } } },
      },
    ]);
    expect(printed(output)).toEqual([
      `Created Chrome instance: ${ID}`,
      `Console URL: ${CONSOLE_URL}`,
      `CDP URL: ${CDP_URL}`,
      'Region: eu-example1',
      `Get its token with: lim chrome get ${ID} --json`,
      `Delete with: lim chrome delete ${ID}`,
    ]);
    expect(registerCreatedInstance).toHaveBeenCalledWith(instance);
    expect(openInBrowser).toHaveBeenCalledWith(CONSOLE_URL);
  });

  test('sends the residential proxy as the API names it, and a saved proxy by name', async () => {
    const onProxy = (proxy: object) => () =>
      Response.json({ ...instance, spec: { ...instance.spec, ...proxy } });
    const managed = setup(
      ChromeCreate,
      ['--residential-proxy', '--no-open'],
      onProxy({ residentialProxy: true }),
    );
    await managed.command.run();
    expect(managed.calls[0]?.body).toEqual({
      spec: { role: { permissions: [] }, proxy: 'limrun/residential' },
    });

    const saved = setup(
      ChromeCreate,
      ['--proxy', 'office', '--no-open'],
      onProxy({ proxy: { id: 'proxy_1', name: 'office', domains: ['*'] } }),
    );
    await saved.command.run();
    expect(saved.calls[0]?.body).toEqual({ spec: { role: { permissions: [] }, proxy: 'office' } });
  });

  test('--stealth sends its settings for the country asked for, and rejects a browser that exits elsewhere', async () => {
    const exits = (proxyCountry: string) => () =>
      Response.json({ ...instance, spec: { ...instance.spec, residentialProxy: true, proxyCountry } });
    const { command, calls } = setup(
      ChromeCreate,
      ['--stealth', '--proxy-country', 'de', '--locale', 'en-GB', '--no-open'],
      exits('DE'),
    );
    await command.run();
    expect(calls[0]?.body).toEqual({
      spec: {
        role: { permissions: [] },
        proxy: 'limrun/residential/DE',
        hideAutomation: true,
        timezone: 'Europe/Berlin',
        locale: 'en-GB',
      },
    });

    const elsewhere = setup(ChromeCreate, ['--stealth', '--proxy-country', 'DE', '--no-open'], exits('NL'));
    await expect(elsewhere.command.run()).rejects.toThrow('exits in NL, not DE');
    const byDefault = setup(ChromeCreate, ['--stealth', '--no-open'], exits('NL'));
    await expect(byDefault.command.run()).rejects.toThrow('exits in NL, not US');
    expect(byDefault.calls[0]?.body).toMatchObject({ spec: { proxy: 'limrun/residential/US' } });
  });

  test('a returned browser that is not on the proxy asked for is an error, not a success', async () => {
    const { command } = setup(ChromeCreate, ['--proxy', 'office', '--no-open']);
    await expect(command.run()).rejects.toThrow(`Instance ${ID} uses no proxy, not office.`);
    expect(registerCreatedInstance).not.toHaveBeenCalled();
  });

  test('--no-open leaves the browser closed', async () => {
    const { command } = setup(ChromeCreate, ['--no-open']);
    await command.run();
    expect(openInBrowser).not.toHaveBeenCalled();
  });

  test('keeps both tokens out of the plain output', async () => {
    const { command, output } = setup(ChromeCreate, []);
    await command.run();
    expect(printed(output).join('\n')).not.toMatch(/lim_instance_token|lim_stream_token/);
  });

  test('sends each flag in the field the API reads it from', async () => {
    const { command, calls } = setup(ChromeCreate, [
      '--name',
      'team/preview',
      '--display-name',
      'checkout-test',
      '--label',
      'env=dev',
      '--label',
      'suite=checkout',
      '--jurisdiction',
      'eu',
      '--inactivity-timeout',
      '10m',
      '--hard-timeout',
      '3h',
      '--permission',
      'asset:name/fixtures/*:read',
      '--reuse-if-exists',
    ]);
    await command.run();
    expect(calls).toEqual([
      {
        method: 'POST',
        path: '/v1/chrome_instances',
        query: { wait: 'true', reuseIfExists: 'true' },
        body: {
          metadata: {
            name: 'team/preview',
            displayName: 'checkout-test',
            labels: { env: 'dev', suite: 'checkout' },
          },
          spec: {
            role: { permissions: ['asset:name/fixtures/*:read'] },
            jurisdiction: 'eu',
            inactivityTimeout: '10m',
            hardTimeout: '3h',
          },
        },
      },
    ]);
  });

  test('a profile key restores and saves the profile, and the role lets the instance do both', async () => {
    const { command, calls } = setup(ChromeCreate, [
      '--snapshot-key',
      'logged-in',
      '--snapshot-restore-keys',
      'logged-in,team-base',
      '--permission',
      'asset:name/fixtures/*:read',
    ]);
    await command.run();
    expect(calls[0]?.body).toEqual({
      spec: {
        role: {
          permissions: [
            'asset:name/fixtures/*:read',
            'asset:name/logged-in*:read',
            'asset:name/team-base*:read',
            'asset:name/logged-in:create',
            'asset:name/logged-in:upload',
            'asset:name/logged-in:update',
          ],
        },
        snapshot: { key: 'logged-in', restoreKeys: ['logged-in', 'team-base'] },
      },
    });
  });

  test('refuses two extension zips of one name before uploading either', async () => {
    const dirs = [
      fs.mkdtempSync(path.join(os.tmpdir(), 'ext-a-')),
      fs.mkdtempSync(path.join(os.tmpdir(), 'ext-b-')),
    ];
    const zips = dirs.map((dir, i) => {
      const zip = path.join(dir, 'extension.zip');
      fs.writeFileSync(zip, `zip ${i}`);
      return zip;
    });
    const { command, calls } = setup(ChromeCreate, [
      '--install-extension',
      zips[0]!,
      '--install-extension',
      zips[1]!,
    ]);
    await expect(command.run()).rejects.toThrow('Two extensions are named extension.zip');
    expect(calls).toEqual([]);
  });

  test('--json returns the instance with its Console and CDP URLs, without opening the console', async () => {
    const { command, json, output } = setup(ChromeCreate, ['--json']);
    await command.run();
    expect(json).toHaveBeenCalledWith({ ...instance, consoleUrl: CONSOLE_URL, cdpUrl: CDP_URL });
    expect(openInBrowser).not.toHaveBeenCalled();
    expect(output).not.toHaveBeenCalled();
  });
});

describe('chrome list', () => {
  const list = (argv: string[]) => setup(ChromeList, argv, () => Response.json([instance]));

  test('shows ready instances unless told otherwise', async () => {
    const { command, calls, table } = list([]);
    await command.run();
    expect(calls).toEqual([{ method: 'GET', path: '/v1/chrome_instances', query: { state: 'ready' } }]);
    expect(table).toHaveBeenCalledWith(
      ['ID', 'Name', 'Region', 'State'],
      [[ID, 'checkout-test', 'eu-example1', 'ready']],
    );
  });

  test.each([
    [['--all'], {}],
    [['--all', '--state', 'creating,ready'], { state: 'creating,ready' }],
    [['--label-selector', 'env=dev'], { state: 'ready', labelSelector: 'env=dev' }],
  ])('%j filters with %j', async (argv, query) => {
    const { command, calls } = list(argv);
    await command.run();
    expect(calls).toEqual([{ method: 'GET', path: '/v1/chrome_instances', query }]);
  });

  test('--json returns the instance resources', async () => {
    const { command, json, table } = list(['--json']);
    await command.run();
    expect(json).toHaveBeenCalledWith([instance]);
    expect(table).not.toHaveBeenCalled();
  });
});

describe('chrome get', () => {
  test('shows the instance named by ID with its CDP URL', async () => {
    const { command, calls, table } = setup(ChromeGet, [ID]);
    await command.run();
    expect(calls).toEqual([{ method: 'GET', path: `/v1/chrome_instances/${ID}`, query: {} }]);
    expect(table).toHaveBeenCalledWith(
      ['ID', 'Name', 'Region', 'State', 'Console URL', 'CDP URL'],
      [[ID, 'checkout-test', 'eu-example1', 'ready', CONSOLE_URL, CDP_URL]],
    );
  });

  test('targets the last created instance without an ID', async () => {
    jest.mocked(loadLastChromeInstance).mockReturnValue({ id: ID, type: 'chrome' });
    const { command, calls, listFallback } = setup(ChromeGet, []);
    await command.run();
    expect(calls.map((call) => call.path)).toEqual([`/v1/chrome_instances/${ID}`]);
    expect(listFallback).not.toHaveBeenCalled();
  });

  test('targets the instance LIM_CHROME_INSTANCE_URL and LIM_CHROME_INSTANCE_TOKEN pin instead of listing', async () => {
    const claims = Buffer.from(JSON.stringify({ iss: 'limrun', scopes: [`chrome:${ID}:all`] })).toString(
      'base64url',
    );
    process.env['LIM_CHROME_INSTANCE_URL'] = `https://node.example.test/v1/${ID}`;
    process.env['LIM_CHROME_INSTANCE_TOKEN'] = `lim_st_eyJhbGciOiJFZERTQSJ9.${claims}.c2ln`;
    try {
      const { command, calls, listFallback } = setup(ChromeGet, []);
      await command.run();
      expect(listFallback).not.toHaveBeenCalled();
      expect(calls.map((call) => call.path)).toEqual([`/v1/chrome_instances/${ID}`]);
    } finally {
      delete process.env['LIM_CHROME_INSTANCE_URL'];
      delete process.env['LIM_CHROME_INSTANCE_TOKEN'];
    }
  });

  test('lists instances when no ID is given and none is remembered', async () => {
    const { command, calls, listFallback } = setup(ChromeGet, []);
    await command.run();
    expect(listFallback).toHaveBeenCalledWith('chrome:list');
    expect(calls).toEqual([]);
  });

  test('--json returns the instance, token included, with its CDP URL', async () => {
    const { command, json } = setup(ChromeGet, ['--id', ID, '--json']);
    await command.run();
    expect(json).toHaveBeenCalledWith({ ...instance, cdpUrl: CDP_URL });
  });

  test('leaves the CDP URL out for an instance that no longer runs', async () => {
    const terminated = { ...instance, status: { state: 'terminated', terminationReason: 'HardTimeout' } };
    const { command, json } = setup(ChromeGet, [ID, '--json'], () => Response.json(terminated));
    await command.run();
    expect(json).toHaveBeenCalledWith(terminated);
  });

  test('refuses an instance ID of another product before calling the API', async () => {
    const { command, calls } = setup(ChromeGet, ['windows_euc_01m02anjqredzr42pcn8s8jx90']);
    await expect(command.run()).rejects.toThrow('Expected a Chrome instance, got windows_euc_');
    expect(calls).toEqual([]);
  });
});

describe('chrome delete', () => {
  const noContent = () => new Response(null, { status: 204 });

  test('deletes the instance and forgets it', async () => {
    const { command, calls, output } = setup(ChromeDelete, [ID], noContent);
    await command.run();
    expect(calls).toEqual([{ method: 'DELETE', path: `/v1/chrome_instances/${ID}`, query: {} }]);
    expect(clearLastInstanceId).toHaveBeenCalledWith(ID);
    expect(printed(output)).toEqual([`Deleted Chrome instance: ${ID}`]);
  });

  test('deletes the last created instance without an ID', async () => {
    jest.mocked(loadLastChromeInstance).mockReturnValue({ id: ID, type: 'chrome' });
    const { command, calls } = setup(ChromeDelete, [], noContent);
    await command.run();
    expect(calls.map((call) => call.path)).toEqual([`/v1/chrome_instances/${ID}`]);
  });

  test('succeeds for an instance that is already gone', async () => {
    const { command, json } = setup(ChromeDelete, [ID, '--json'], () =>
      Response.json({ message: 'instance not found' }, { status: 404 }),
    );
    await command.run();
    expect(clearLastInstanceId).toHaveBeenCalledWith(ID);
    expect(json).toHaveBeenCalledWith({ ok: true, id: ID });
  });

  test('says how to create an instance when there is none to delete', async () => {
    const { command, calls } = setup(ChromeDelete, []);
    await expect(command.run()).rejects.toThrow(
      /no recent Chrome instance found[^]*create one first with: lim chrome create/,
    );
    expect(calls).toEqual([]);
  });

  test('reports any other failure instead of forgetting the instance', async () => {
    const { command } = setup(ChromeDelete, [ID], () =>
      Response.json({ message: 'forbidden' }, { status: 403 }),
    );
    await expect(command.run()).rejects.toThrow('forbidden');
    expect(clearLastInstanceId).not.toHaveBeenCalled();
  });
});
