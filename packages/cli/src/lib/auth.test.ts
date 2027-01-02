import { AuthenticationError, PermissionDeniedError } from '@limrun/api';
import { isLoginRequiredError, loginWithOptions } from './auth';
import { type TelemetryCapture } from './telemetry';

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('login-required errors', () => {
  const headers = new Headers();

  it('accepts standard authentication errors', () => {
    expect(isLoginRequiredError(new AuthenticationError(401, {}, undefined, headers))).toBe(true);
  });

  it('accepts unauthenticated responses returned as permission errors', () => {
    const error = new PermissionDeniedError(
      403,
      { message: 'unauthenticated: no such token found' },
      undefined,
      headers,
    );
    expect(isLoginRequiredError(error)).toBe(true);
  });

  it('rejects genuine permission errors', () => {
    const error = new PermissionDeniedError(403, { message: 'operation is not allowed' }, undefined, headers);
    expect(isLoginRequiredError(error)).toBe(false);
  });
});

describe('CLI browser authentication telemetry', () => {
  it('carries the anonymous ID and records the user who approved the login', async () => {
    const fetcher = jest
      .fn<ReturnType<typeof fetch>, Parameters<typeof fetch>>()
      .mockResolvedValueOnce(
        jsonResponse(201, {
          sessionId: 'session_1',
          device_code: 'session-secret',
          phrase: 'amber river',
          verificationUrl: 'https://console.example.test/authn/cli?session=session_1',
          expiresAt: '2026-08-04T12:00:00Z',
          pollIntervalSeconds: 1,
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse(200, {
          token_type: 'DPoP',
          session_id: 'session',
          refresh_token: 'lim_dr_test',
          expires_in: 900,
          access_token: 'lim_dp_test',
          organizationId: 'org_123',
          userTid: 'user_123',
        }),
      );
    const telemetry = jest.fn<ReturnType<TelemetryCapture>, Parameters<TelemetryCapture>>();
    const sessionWriter = jest.fn();
    const telemetryUserWriter = jest.fn();

    await loginWithOptions({
      localBrowser: false,
      apiEndpoint: 'https://api.example.test',
      consoleEndpoint: 'https://console.example.test',
      version: '1.2.3',
      hostname: 'developer-laptop',
      anonymousId: '7cbf5b3d-a2bb-4b5f-92d7-48ec09e025f8',
      fetcher,
      telemetry,
      sessionWriter,
      telemetryUserWriter,
      opener: jest.fn(),
      log: jest.fn(),
    });

    const [, createInit] = fetcher.mock.calls[0]!;
    expect(JSON.parse(String(createInit?.body))).toEqual({
      device: { dpop_jkt: expect.any(String) },
      hostname: 'developer-laptop',
      cliVersion: '1.2.3',
      anonymousId: '7cbf5b3d-a2bb-4b5f-92d7-48ec09e025f8',
    });
    expect(sessionWriter).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(Object),
      expect.objectContaining({ access_token: 'lim_dp_test' }),
    );
    expect(telemetryUserWriter).toHaveBeenCalledWith('user_123');
    expect(telemetry).toHaveBeenNthCalledWith(1, 'cli_auth_started', {
      auth_method: 'browser',
    });
    expect(telemetry).toHaveBeenCalledTimes(1);
  });

  it('records a categorized failure without changing the login error', async () => {
    const fetcher = jest
      .fn<ReturnType<typeof fetch>, Parameters<typeof fetch>>()
      .mockResolvedValue(jsonResponse(500, { message: 'database down' }));
    const telemetry = jest.fn<ReturnType<TelemetryCapture>, Parameters<TelemetryCapture>>();

    await expect(
      loginWithOptions({
        localBrowser: false,
        apiEndpoint: 'https://api.example.test',
        consoleEndpoint: 'https://console.example.test',
        version: '1.2.3',
        hostname: 'developer-laptop',
        anonymousId: '7cbf5b3d-a2bb-4b5f-92d7-48ec09e025f8',
        fetcher,
        telemetry,
        opener: jest.fn(),
        log: jest.fn(),
      }),
    ).rejects.toThrow('database down');

    expect(telemetry).toHaveBeenNthCalledWith(2, 'cli_auth_failed', {
      auth_method: 'browser',
      error_category: 'unknown',
    });
  });
});

describe('waiting for the browser approval', () => {
  afterEach(() => jest.useRealTimers());

  it('retries when the response stalls after its headers arrive', async () => {
    let polls = 0;
    const sessionWriter = jest.fn();
    const stalled = () =>
      new Response(
        new ReadableStream({ start: (controller) => controller.error(new Error('The operation timed out')) }),
      );
    await loginWithOptions({
      localBrowser: false,
      apiEndpoint: 'https://api.example.com',
      consoleEndpoint: 'https://console.example.com',
      version: 'test',
      log: () => {},
      opener: () => {},
      telemetry: () => true,
      telemetryUserWriter: () => {},
      sessionWriter,
      fetcher: async (input) => {
        if (String(input).endsWith('/authn/cli/sessions')) {
          return Response.json({
            sessionId: 'clisess_test',
            device_code: 'secret',
            phrase: 'cosmic-otter-band',
            expiresAt: new Date(Date.now() + 60_000).toISOString(),
          });
        }
        polls += 1;
        return polls === 1 ? stalled() : (
            Response.json({
              token_type: 'DPoP',
              session_id: 'session',
              refresh_token: 'lim_dr_test',
              expires_in: 900,
              access_token: 'lim_dp_test',
            })
          );
      },
    });
    expect(sessionWriter).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(Object),
      expect.objectContaining({ access_token: 'lim_dp_test' }),
    );
  });

  it('keeps waiting past a failed request until the person approves', async () => {
    jest.useFakeTimers();
    const start = Date.now();
    const expiresAt = start + 30 * 60_000;
    // Web Crypto completes outside Jest's fake clock. Start advancing time
    // only after the first signed poll has reached the transport.
    let started!: () => void;
    const firstPoll = new Promise<void>((resolve) => {
      started = resolve;
    });
    let polls = 0;
    const fetcher: typeof fetch = async (_input) => {
      if (String(_input).endsWith('/sessions')) {
        return jsonResponse(201, {
          sessionId: 'session_1',
          device_code: 'session-secret',
          phrase: 'amber river',
          verificationUrl: 'https://console.example.test/authn/cli?session=session_1',
          expiresAt: new Date(expiresAt).toISOString(),
          pollIntervalSeconds: 60,
        });
      }
      if (++polls === 1) {
        started();
        throw new DOMException('The operation was aborted due to timeout', 'TimeoutError');
      }
      return Date.now() - start < 20 * 60_000 ?
          jsonResponse(400, { error: 'authorization_pending' })
        : jsonResponse(200, {
            token_type: 'DPoP',
            session_id: 'session',
            refresh_token: 'lim_dr_test',
            expires_in: 900,
            access_token: 'lim_dp_test',
          });
    };
    const sessionWriter = jest.fn();
    const log = jest.fn();

    const login = loginWithOptions({
      localBrowser: false,
      apiEndpoint: 'https://api.example.test',
      consoleEndpoint: 'https://console.example.test',
      version: '1.2.3',
      hostname: 'cloud-agent',
      anonymousId: '7cbf5b3d-a2bb-4b5f-92d7-48ec09e025f8',
      fetcher,
      telemetry: jest.fn().mockResolvedValue(true),
      sessionWriter,
      telemetryUserWriter: jest.fn(),
      opener: jest.fn(),
      log,
    });
    await firstPoll;
    await jest.advanceTimersByTimeAsync(21 * 60_000);
    await login;
    expect(polls).toBe(21);

    expect(sessionWriter).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(Object),
      expect.objectContaining({ access_token: 'lim_dp_test' }),
    );
    expect(log).toHaveBeenCalledWith(expect.stringContaining('works for 30 minutes'));
  });
});
