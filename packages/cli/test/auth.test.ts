const API_ENDPOINT = 'https://api.example.test';
const CONSOLE_ENDPOINT = 'https://console.example.test';

function jsonResponse(body: unknown, init?: ResponseInit): Response {
  return new Response(JSON.stringify(body), {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  });
}

function requestUrl(input: string | URL | Request): URL {
  if (input instanceof URL) {
    return input;
  }
  if (typeof input === 'string') {
    return new URL(input);
  }
  return new URL(input.url);
}

function sessionResponse(overrides: Partial<Record<string, unknown>> = {}): Response {
  return jsonResponse(
    {
      sessionId: 'clisess_test',
      device_code: 'secret_test',
      phrase: 'cosmic-otter-band',
      verificationUrl: `${CONSOLE_ENDPOINT}/authn/cli?session=clisess_test`,
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      pollIntervalSeconds: 1,
      ...overrides,
    },
    { status: 201 },
  );
}

describe('lim login rendezvous session', () => {
  test('creates a session, opens the approval URL, polls, and saves the bound session', async () => {
    const saved: string[] = [];
    const openedUrls: string[] = [];
    const requests: Array<{ body: string | undefined; method: string; url: string }> = [];
    const { loginWithOptions } = await import('../src/lib/auth');

    const fetcher: typeof fetch = async (input, init) => {
      const url = requestUrl(input);
      requests.push({
        body: typeof init?.body === 'string' ? init.body : undefined,
        method: init?.method ?? 'GET',
        url: url.toString(),
      });
      if (url.pathname === '/authn/cli/sessions') {
        expect(init?.signal).toBeInstanceOf(AbortSignal);
        return sessionResponse();
      }
      if (url.pathname === '/authn/session/token') {
        expect(new URLSearchParams(String(init?.body)).get('device_code')).toBe('secret_test');
        expect(new Headers(init?.headers).get('DPoP')).toBeTruthy();
        expect(init?.signal).toBeInstanceOf(AbortSignal);
        return jsonResponse({
          token_type: 'DPoP',
          session_id: 'session',
          refresh_token: 'lim_dr_test',
          expires_in: 900,
          access_token: 'lim_dp_test',
        });
      }
      return jsonResponse({ message: 'not found' }, { status: 404 });
    };

    await loginWithOptions({
      localBrowser: false,
      apiEndpoint: API_ENDPOINT,
      consoleEndpoint: CONSOLE_ENDPOINT,
      version: 'test',
      hostname: 'test-host',
      anonymousId: '018f47a2-8b9c-7def-8123-456789abcdef',
      fetcher,
      sessionWriter: (_api, _key, partial) => {
        saved.push(partial.access_token);
      },
      opener: (url) => {
        openedUrls.push(url);
      },
      log: () => {},
      timeoutMs: 1_000,
    });

    expect(saved).toEqual(['lim_dp_test']);
    expect(openedUrls).toEqual([`${CONSOLE_ENDPOINT}/authn/cli?session=clisess_test`]);
    expect(requests.map(({ method, url }) => ({ method, url }))).toEqual([
      { method: 'POST', url: API_ENDPOINT + '/authn/cli/sessions' },
      { method: 'POST', url: API_ENDPOINT + '/authn/session/token' },
    ]);
    expect(JSON.parse(requests[0]!.body!)).toEqual({
      hostname: 'test-host',
      cliVersion: 'test',
      device: { dpop_jkt: expect.any(String) },
      anonymousId: '018f47a2-8b9c-7def-8123-456789abcdef',
    });
  });

  test('falls back to console endpoint when the backend omits verificationUrl', async () => {
    const openedUrls: string[] = [];
    const { loginWithOptions } = await import('../src/lib/auth');

    const fetcher: typeof fetch = async (input) => {
      const url = requestUrl(input);
      if (url.pathname === '/authn/cli/sessions') {
        return sessionResponse({ verificationUrl: '' });
      }
      return jsonResponse({
        token_type: 'DPoP',
        session_id: 'session',
        refresh_token: 'lim_dr_test',
        expires_in: 900,
        access_token: 'lim_dp_test',
      });
    };

    await loginWithOptions({
      localBrowser: false,
      apiEndpoint: API_ENDPOINT,
      consoleEndpoint: CONSOLE_ENDPOINT,
      version: 'test',
      fetcher,
      sessionWriter: () => {},
      opener: (url) => {
        openedUrls.push(url);
      },
      log: () => {},
      timeoutMs: 1_000,
    });

    expect(openedUrls).toEqual([`${CONSOLE_ENDPOINT}/authn/cli?session=clisess_test`]);
  });

  test('rejects when the browser never approves the session', async () => {
    const { loginWithOptions } = await import('../src/lib/auth');

    const fetcher: typeof fetch = async (input) => {
      const url = requestUrl(input);
      if (url.pathname === '/authn/cli/sessions') {
        return sessionResponse();
      }
      return jsonResponse({ status: 'pending' }, { status: 202 });
    };

    await expect(
      loginWithOptions({
        localBrowser: false,
        apiEndpoint: API_ENDPOINT,
        consoleEndpoint: CONSOLE_ENDPOINT,
        version: 'test',
        fetcher,
        sessionWriter: () => {},
        opener: () => undefined,
        log: () => {},
        timeoutMs: 10,
      }),
    ).rejects.toThrow('Login timed out waiting for browser authorization');
  });

  test('rejects cleanly when saving the api key fails', async () => {
    const { loginWithOptions } = await import('../src/lib/auth');

    const fetcher: typeof fetch = async (input) => {
      const url = requestUrl(input);
      if (url.pathname === '/authn/cli/sessions') {
        return sessionResponse();
      }
      return jsonResponse({
        token_type: 'DPoP',
        session_id: 'session',
        refresh_token: 'lim_dr_test',
        expires_in: 900,
        access_token: 'lim_dp_test',
      });
    };

    await expect(
      loginWithOptions({
        localBrowser: false,
        apiEndpoint: API_ENDPOINT,
        consoleEndpoint: CONSOLE_ENDPOINT,
        version: 'test',
        fetcher,
        sessionWriter: () => {
          throw new Error('disk full');
        },
        opener: () => undefined,
        log: () => {},
        timeoutMs: 1_000,
      }),
    ).rejects.toThrow('disk full');
  });

  test('sends phrase and URL through the provided logger only', async () => {
    const logs: string[] = [];
    const { loginWithOptions } = await import('../src/lib/auth');

    const fetcher: typeof fetch = async (input) => {
      const url = requestUrl(input);
      if (url.pathname === '/authn/cli/sessions') {
        return sessionResponse({ expiresAt: new Date(Date.now() + 30 * 60_000).toISOString() });
      }
      return jsonResponse({
        token_type: 'DPoP',
        session_id: 'session',
        refresh_token: 'lim_dr_test',
        expires_in: 900,
        access_token: 'lim_dp_test',
      });
    };

    await loginWithOptions({
      localBrowser: false,
      apiEndpoint: API_ENDPOINT,
      consoleEndpoint: CONSOLE_ENDPOINT,
      version: 'test',
      fetcher,
      sessionWriter: () => {},
      opener: () => undefined,
      log: (message) => logs.push(message),
      timeoutMs: 1_000,
    });

    expect(logs).toEqual([
      '\nConfirm this phrase in your browser: cosmic-otter-band',
      `Opening this URL to log in: ${CONSOLE_ENDPOINT}/authn/cli?session=clisess_test\n\n`,
      'Waiting for you to confirm in browser. The link works for 30 minutes...',
    ]);
  });

  test('waits for browser opening before completing login', async () => {
    const saved: string[] = [];
    const { loginWithOptions } = await import('../src/lib/auth');
    let finishOpen!: () => void;
    const openerFinished = new Promise<void>((resolve) => {
      finishOpen = resolve;
    });

    const fetcher: typeof fetch = async (input) => {
      const url = requestUrl(input);
      if (url.pathname === '/authn/cli/sessions') {
        return sessionResponse();
      }
      return jsonResponse({
        token_type: 'DPoP',
        session_id: 'session',
        refresh_token: 'lim_dr_test',
        expires_in: 900,
        access_token: 'lim_dp_test',
      });
    };

    const loginPromise = loginWithOptions({
      localBrowser: false,
      apiEndpoint: API_ENDPOINT,
      consoleEndpoint: CONSOLE_ENDPOINT,
      version: 'test',
      fetcher,
      sessionWriter: (_api, _key, partial) => {
        saved.push(partial.access_token);
      },
      opener: () => openerFinished,
      log: () => {},
      timeoutMs: 1_000,
    });

    await expect(Promise.race([loginPromise.then(() => 'done'), Promise.resolve('pending')])).resolves.toBe(
      'pending',
    );
    expect(saved).toEqual([]);

    finishOpen();
    await loginPromise;
    expect(saved).toEqual(['lim_dp_test']);
  });

  test('gives up on a hung session creation and names the server', async () => {
    const { loginWithOptions } = await import('../src/lib/auth');
    const timeout = jest.spyOn(AbortSignal, 'timeout').mockReturnValue(AbortSignal.abort());
    const fetcher: typeof fetch = async (_input, init) => {
      init?.signal?.throwIfAborted();
      return new Promise<Response>(() => {});
    };

    try {
      await expect(
        loginWithOptions({
          localBrowser: false,
          apiEndpoint: API_ENDPOINT,
          consoleEndpoint: CONSOLE_ENDPOINT,
          version: 'test',
          fetcher,
          sessionWriter: () => {},
          opener: () => undefined,
          log: () => {},
        }),
      ).rejects.toThrow(`Could not reach ${API_ENDPOINT} to start the login`);
    } finally {
      timeout.mockRestore();
    }
  });

  test('retries transient polling failures until approval', async () => {
    const { loginWithOptions } = await import('../src/lib/auth');
    const saved: string[] = [];
    let pollCount = 0;

    const fetcher: typeof fetch = async (input) => {
      const url = requestUrl(input);
      if (url.pathname === '/authn/cli/sessions') {
        return sessionResponse({ pollIntervalSeconds: 0 });
      }
      pollCount += 1;
      if (pollCount === 1) {
        throw new Error('temporary network failure');
      }
      if (pollCount === 2) {
        return jsonResponse({ message: 'try again' }, { status: 503 });
      }
      return jsonResponse({
        token_type: 'DPoP',
        session_id: 'session',
        refresh_token: 'lim_dr_test',
        expires_in: 900,
        access_token: 'lim_dp_test',
      });
    };

    await loginWithOptions({
      localBrowser: false,
      apiEndpoint: API_ENDPOINT,
      consoleEndpoint: CONSOLE_ENDPOINT,
      version: 'test',
      fetcher,
      sessionWriter: (_api, _key, partial) => {
        saved.push(partial.access_token);
      },
      opener: () => undefined,
      log: () => {},
      timeoutMs: 3_000,
    });

    expect(pollCount).toBe(3);
    expect(saved).toEqual(['lim_dp_test']);
  });
});
