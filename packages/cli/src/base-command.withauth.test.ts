import { AuthenticationError, NotFoundError, PermissionDeniedError } from '@limrun/api';
import { BaseCommand } from './base-command';
import { login } from './lib/auth';
import { readConfig } from './lib/config';

jest.mock('./lib/auth', () => ({
  ...jest.requireActual('./lib/auth'),
  login: jest.fn(),
}));

jest.mock('./lib/config', () => ({
  ...jest.requireActual('./lib/config'),
  readConfig: jest.fn(),
  clearLastInstanceId: jest.fn(),
}));

jest.mock('./lib/daemon', () => ({
  ...jest.requireActual('./lib/daemon'),
  stopDaemon: jest.fn(),
}));

const loginMock = login as jest.MockedFunction<typeof login>;
const readConfigMock = readConfig as jest.MockedFunction<typeof readConfig>;

class TestCommand extends BaseCommand {
  infoLines: string[] = [];

  async run(): Promise<void> {}

  protected override info(message = ''): void {
    this.infoLines.push(message);
  }

  setFlags(flags: Record<string, unknown>): void {
    // Assign directly: setParsedFlags has session/telemetry side effects
    // irrelevant to withAuth.
    (this as unknown as { _parsedFlags: Record<string, unknown> })._parsedFlags = flags;
  }

  getClient() {
    return this.client;
  }

  runWithAuth<T>(fn: () => Promise<T>): Promise<T> {
    return this.withAuth(fn);
  }
}

function makeCommand(flags: Record<string, unknown> = {}): TestCommand {
  const cmd = new TestCommand([], {} as never);
  cmd.setFlags(flags);
  return cmd;
}

function unauthenticated403(): PermissionDeniedError {
  return new PermissionDeniedError(
    403,
    { message: 'unauthenticated: no such token found' },
    undefined,
    new Headers(),
  );
}

function withTty<T>(fn: () => Promise<T>): Promise<T> {
  const stdin = Object.getOwnPropertyDescriptor(process.stdin, 'isTTY');
  const stderr = Object.getOwnPropertyDescriptor(process.stderr, 'isTTY');
  Object.defineProperty(process.stdin, 'isTTY', { value: true, configurable: true });
  Object.defineProperty(process.stderr, 'isTTY', { value: true, configurable: true });
  const restore = () => {
    if (stdin) Object.defineProperty(process.stdin, 'isTTY', stdin);
    else delete (process.stdin as { isTTY?: boolean }).isTTY;
    if (stderr) Object.defineProperty(process.stderr, 'isTTY', stderr);
    else delete (process.stderr as { isTTY?: boolean }).isTTY;
  };
  return fn().finally(restore);
}

describe('withAuth login handling', () => {
  beforeEach(() => {
    loginMock.mockReset();
    readConfigMock.mockReset();
    readConfigMock.mockReturnValue({
      apiKey: '',
      apiEndpoint: 'https://api.example.test',
      consoleEndpoint: 'https://console.example.test',
    });
  });

  it('guides a never-logged-in user instead of starting a login', async () => {
    const cmd = makeCommand();
    await expect(cmd.runWithAuth(() => Promise.reject(unauthenticated403()))).rejects.toThrow(
      /Not authenticated\. Run `lim login` locally\. For CI\/CD, see `lim workload-identity setup --help`.*LIM_API_KEY.*--api-key/,
    );
    expect(loginMock).not.toHaveBeenCalled();
  });

  it('re-logins and retries when a stored credential is rejected interactively', async () => {
    readConfigMock.mockReturnValue({
      apiKey: 'lim_stale_key',
      apiEndpoint: 'https://api.example.test',
      consoleEndpoint: 'https://console.example.test',
    });
    loginMock.mockResolvedValue(undefined as never);
    const cmd = makeCommand();
    const fn = jest
      .fn<Promise<string>, []>()
      .mockRejectedValueOnce(new AuthenticationError(401, {}, undefined, new Headers()))
      .mockResolvedValueOnce('ok');
    await withTty(async () => {
      await expect(cmd.runWithAuth(fn)).resolves.toBe('ok');
    });
    expect(loginMock).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('fails without a login when an explicit key is rejected', async () => {
    readConfigMock.mockReturnValue({
      apiKey: 'lim_stored_key',
      apiEndpoint: 'https://api.example.test',
      consoleEndpoint: 'https://console.example.test',
    });
    const cmd = makeCommand({ 'api-key': 'lim_revoked_key' });
    await withTty(async () => {
      await expect(cmd.runWithAuth(() => Promise.reject(unauthenticated403()))).rejects.toThrow(
        /The API key was rejected; it may be revoked or expired\./,
      );
    });
    expect(loginMock).not.toHaveBeenCalled();
  });

  it('fails with guidance instead of blocking when not interactive', async () => {
    readConfigMock.mockReturnValue({
      apiKey: 'lim_stale_key',
      apiEndpoint: 'https://api.example.test',
      consoleEndpoint: 'https://console.example.test',
    });
    // Jest runs without a TTY, matching CI and piped invocations.
    const cmd = makeCommand();
    await expect(cmd.runWithAuth(() => Promise.reject(unauthenticated403()))).rejects.toThrow(
      /Session expired\. Run `lim login` to re-authenticate\./,
    );
    expect(loginMock).not.toHaveBeenCalled();
  });

  it('fails with guidance under --json even on a TTY', async () => {
    readConfigMock.mockReturnValue({
      apiKey: 'lim_stale_key',
      apiEndpoint: 'https://api.example.test',
      consoleEndpoint: 'https://console.example.test',
    });
    const cmd = makeCommand({ json: true });
    await withTty(async () => {
      await expect(cmd.runWithAuth(() => Promise.reject(unauthenticated403()))).rejects.toThrow(
        /Session expired\. Run `lim login` to re-authenticate\./,
      );
    });
    expect(loginMock).not.toHaveBeenCalled();
  });

  it('rethrows genuine permission errors untouched', async () => {
    const err = new PermissionDeniedError(
      403,
      { message: 'operation is not allowed' },
      undefined,
      new Headers(),
    );
    const cmd = makeCommand();
    await expect(cmd.runWithAuth(() => Promise.reject(err))).rejects.toBe(err);
    expect(loginMock).not.toHaveBeenCalled();
  });

  it('still constructs a client without any credential (keyless instance paths)', () => {
    const cmd = makeCommand();
    const client = (cmd as unknown as { client: unknown }).client;
    expect(client).toBeDefined();
  });
});

describe('workload identity selection', () => {
  const originalEnv = process.env;
  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env['GITHUB_ACTIONS'];
    delete process.env['LIM_API_KEY'];
    process.env['LIMRUN_WORKLOAD_IDENTITY_TOKEN_FILE'] = '/tmp/workload.jwt';
    process.env['LIMRUN_WORKLOAD_IDENTITY_BINDING_ID'] = 'binding_test';
    readConfigMock.mockReturnValue({
      apiKey: 'lim_saved_login',
      apiEndpoint: 'https://api.example.test',
      consoleEndpoint: 'https://console.example.test',
    });
    loginMock.mockReset();
  });
  afterEach(() => {
    process.env = originalEnv;
  });

  it('uses workload identity ahead of a saved login', () => {
    expect(makeCommand().getClient().apiKey).toBeNull();
  });

  it('uses a workload token from the environment ahead of a saved login', () => {
    delete process.env['LIMRUN_WORKLOAD_IDENTITY_TOKEN_FILE'];
    delete process.env['LIMRUN_WORKLOAD_IDENTITY_BINDING_ID'];
    process.env['LIMRUN_WORKLOAD_IDENTITY_TOKEN'] = 'external.jwt';
    expect(makeCommand().getClient().apiKey).toBeNull();
    process.env['LIMRUN_WORKLOAD_IDENTITY_BINDING_ID'] = 'binding_test';
    expect(makeCommand().getClient().apiKey).toBeNull();
  });

  it.each(['false', '0', 'no'])('keeps the saved login when the injected flag is %s', (value) => {
    delete process.env['LIMRUN_WORKLOAD_IDENTITY_TOKEN_FILE'];
    delete process.env['LIMRUN_WORKLOAD_IDENTITY_BINDING_ID'];
    process.env['LIMRUN_WORKLOAD_IDENTITY_TOKEN_INJECTED'] = value;
    expect(makeCommand().getClient().apiKey).toBe('lim_saved_login');
  });

  it('uses an injected workload token ahead of a saved login', () => {
    delete process.env['LIMRUN_WORKLOAD_IDENTITY_TOKEN_FILE'];
    process.env['LIMRUN_WORKLOAD_IDENTITY_TOKEN_INJECTED'] = 'true';
    expect(makeCommand().getClient().apiKey).toBeNull();
  });

  it('keeps explicit API keys ahead of workload identity', () => {
    expect(makeCommand({ 'api-key': 'lim_explicit' }).getClient().apiKey).toBe('lim_explicit');
    process.env['LIM_API_KEY'] = 'lim_env';
    expect(makeCommand().getClient().apiKey).toBe('lim_env');
  });

  it('does not replace rejected workload credentials with browser login', async () => {
    const err = unauthenticated403();
    await withTty(async () => {
      await expect(makeCommand().runWithAuth(() => Promise.reject(err))).rejects.toBe(err);
    });
    expect(loginMock).not.toHaveBeenCalled();
  });

  it('fails on incomplete federation configuration instead of using a saved login', () => {
    delete process.env['LIMRUN_WORKLOAD_IDENTITY_TOKEN_FILE'];
    expect(() => makeCommand().getClient()).toThrow('workloadTokenFile');
  });
});

describe('GitHub Actions workload identity', () => {
  beforeEach(() => {
    jest.replaceProperty(process, 'env', {
      GITHUB_ACTIONS: 'true',
      ACTIONS_ID_TOKEN_REQUEST_URL: 'https://actions.example.test/idtoken?job=42',
      ACTIONS_ID_TOKEN_REQUEST_TOKEN: 'runner-secret',
      LIMRUN_WORKLOAD_IDENTITY_BINDING_ID: 'binding_ci',
    });
    readConfigMock.mockReturnValue({
      apiKey: 'lim_saved_login',
      apiEndpoint: 'https://api.example.test',
      consoleEndpoint: 'https://console.example.test',
    });
  });
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('requests a fresh GitHub token on each exchange and caches the Limrun session between them', async () => {
    const now = Date.now();
    const clock = jest.spyOn(Date, 'now').mockReturnValue(now);
    const identities: string[] = [];
    const sessions: string[] = [];
    const fetcher = jest.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      const auth = new Headers(init?.headers).get('authorization');
      if (String(url).startsWith('https://actions.example.test/')) {
        expect(String(url)).toBe('https://actions.example.test/idtoken?job=42&audience=limrun');
        expect(init?.redirect).toBe('error');
        expect(auth).toBe('Bearer runner-secret');
        return Response.json({ value: `jwt-${identities.length + 1}` });
      }
      if (String(url) === 'https://sts.limrun.com/v1/access_tokens') {
        const form = new URLSearchParams(String(init?.body));
        expect(form.get('audience')).toBe('binding_ci');
        identities.push(form.get('subject_token')!);
        return Response.json({
          access_token: `session-${identities.length}`,
          token_type: 'Bearer',
          expires_in: 300,
        });
      }
      sessions.push(auth!);
      return Response.json({ items: [] });
    });
    const client = makeCommand().getClient();
    expect(fetcher).not.toHaveBeenCalled();
    await client.iosInstances.list();
    await client.iosInstances.list();
    clock.mockReturnValue(now + 301_000);
    await client.iosInstances.list();
    expect(identities).toEqual(['jwt-1', 'jwt-2']);
    expect(sessions).toEqual(['Bearer session-1', 'Bearer session-1', 'Bearer session-2']);
    expect(fetcher).toHaveBeenCalledTimes(7);
  });

  it('sends a custom audience only to GitHub and refuses an invalid response without printing it', async () => {
    process.env['LIMRUN_WORKLOAD_IDENTITY_AUDIENCE'] = 'https://ci.example/a?x=1&y=2';
    const fetcher = jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('secret response'));
    await expect(makeCommand().getClient().iosInstances.list()).rejects.toThrow(
      'GitHub Actions OIDC response did not contain an identity token',
    );
    expect(fetcher).toHaveBeenCalledTimes(1);
    const url = new URL(String(fetcher.mock.calls[0]![0]));
    expect(url.searchParams.get('audience')).toBe(process.env['LIMRUN_WORKLOAD_IDENTITY_AUDIENCE']);
  });

  it.each(['ACTIONS_ID_TOKEN_REQUEST_URL', 'ACTIONS_ID_TOKEN_REQUEST_TOKEN'])(
    'explains the required permission when %s is missing',
    async (key) => {
      delete process.env[key];
      const fetcher = jest.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('unexpected request'));
      await expect(makeCommand().getClient().iosInstances.list()).rejects.toThrow('id-token: write');
      expect(fetcher).not.toHaveBeenCalled();
    },
  );

  it('never sends the runner credential over HTTP', async () => {
    process.env['ACTIONS_ID_TOKEN_REQUEST_URL'] = 'http://actions.example.test/idtoken';
    const fetcher = jest.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('unexpected request'));
    await expect(makeCommand().getClient().iosInstances.list()).rejects.toThrow('invalid OIDC request URL');
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('stops at a rejected OIDC request', async () => {
    const fetcher = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response('secret response', { status: 403 }));
    await expect(makeCommand().getClient().iosInstances.list()).rejects.toThrow(
      'GitHub Actions OIDC token request returned HTTP 403',
    );
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('does not opt in without a binding or override an explicit API key', () => {
    expect(makeCommand({ 'api-key': 'lim_explicit' }).getClient().apiKey).toBe('lim_explicit');
    process.env['LIM_API_KEY'] = 'lim_env';
    expect(makeCommand().getClient().apiKey).toBe('lim_env');
    delete process.env['LIM_API_KEY'];
    delete process.env['LIMRUN_WORKLOAD_IDENTITY_BINDING_ID'];
    expect(makeCommand().getClient().apiKey).toBe('lim_saved_login');
  });

  it.each([
    ['LIMRUN_WORKLOAD_IDENTITY_TOKEN', 'explicit.jwt'],
    ['LIMRUN_WORKLOAD_IDENTITY_TOKEN_INJECTED', 'true'],
  ])('prefers %s to GitHub discovery', async (key, value) => {
    process.env[key] = value;
    const fetcher = jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 400 }));
    await expect(makeCommand().getClient().iosInstances.list()).rejects.toThrow(
      'Workload token exchange returned HTTP 400',
    );
    expect(fetcher).toHaveBeenCalledTimes(1);
    const [url, exchange] = fetcher.mock.calls[0]!;
    expect(url).toBe('https://sts.limrun.com/v1/access_tokens');
    expect(new URLSearchParams(String(exchange?.body)).get('subject_token')).toBe(
      value === 'true' ? null : value,
    );
  });

  it('reports an unreadable explicit token file instead of falling back to GitHub', async () => {
    process.env['LIMRUN_WORKLOAD_IDENTITY_TOKEN_FILE'] = '/missing/workload.jwt';
    const fetcher = jest.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('unexpected request'));
    await expect(makeCommand().getClient().iosInstances.list()).rejects.toThrow('ENOENT');
    expect(fetcher).not.toHaveBeenCalled();
  });
});

describe('withAuth on a missing instance', () => {
  it.each(['macos_us_abc', 'windows_us_abc', 'chrome_us_abc'])(
    'never offers to replace %s, which is never created on its own',
    async (id) => {
      const cmd = makeCommand({});
      // A command whose own instances are replaced, so only the ID's platform keeps this one from it.
      cmd.id = 'ios:tap';
      (cmd as unknown as { _lastResolvedInstanceId: string })._lastResolvedInstanceId = id;
      const gone = new NotFoundError(404, { message: 'instance not found' }, undefined, new Headers());
      await expect(cmd.runWithAuth(() => Promise.reject(gone))).rejects.toThrow(
        `Instance ${id} was not found. Local session and cached state were cleaned up.`,
      );
    },
  );
});

describe('workload identity token service', () => {
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
    jest.restoreAllMocks();
  });

  test.each([
    { name: 'defaults to sts.limrun.com', env: {}, sts: 'https://sts.limrun.com' },
    {
      name: "uses the instance pod's region",
      env: { STS_URL: 'https://sts.region.example' },
      sts: 'https://sts.region.example',
    },
    {
      name: 'LIMRUN_STS_BASE_URL overrides STS_URL',
      env: { STS_URL: 'https://sts.region.example', LIMRUN_STS_BASE_URL: 'https://sts.custom.example' },
      sts: 'https://sts.custom.example',
    },
  ])('$name', async ({ env, sts }) => {
    readConfigMock.mockReturnValue({} as never);
    process.env = {
      ...saved,
      LIM_API_KEY: '',
      LIMRUN_STS_BASE_URL: '',
      STS_URL: '',
      LIMRUN_WORKLOAD_IDENTITY_BINDING_ID: '',
      LIMRUN_WORKLOAD_IDENTITY_TOKEN: 'projected',
      DIRECTOR_URL: 'https://director.example',
      ...env,
    };
    const urls: string[] = [];
    jest.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      urls.push(String(url));
      return Response.json({ message: 'denied' }, { status: 403 });
    });
    await expect(
      makeCommand().getClient().assets.createUploadURL('asset_01h455vb4pex5vsknk084sn02q'),
    ).rejects.toThrow('Workload token exchange returned HTTP 403');
    expect(urls).toEqual([`${sts}/v1/access_tokens`]);
  });
});
