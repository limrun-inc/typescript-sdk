import { createPublicKey, verify } from 'node:crypto';
import { mkdtempSync, rmSync, readdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import { join } from 'node:path';
import { createKey, sessionClient, storeSession, forgetSession, hasSession, signer } from './session';
import { digest, publicKey } from '@limrun/device-keys';
import { isLoginRequiredError, loginWithOptions } from './auth';

const api = 'https://api.example.test';

test('signed SDK calls share a refresh and bind each proof to its own URL, method and grant', async () => {
  const home = mkdtempSync(join(os.tmpdir(), 'lim-session-'));
  const dir = jest.spyOn(os, 'homedir').mockReturnValue(home);
  const grant = {
    token_type: 'DPoP' as const,
    session_id: 'one',
    expires_in: 5,
    refresh_token: 'lim_dr_test',
    access_token: 'lim_dp_first',
  };
  const calls = jest.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
    expect(new URLSearchParams(String(init?.body)).get('refresh_token')).toBe('lim_dr_test');
    expect(new Headers(init?.headers).get('DPoP')).toBeTruthy();
    return Response.json({ ...grant, expires_in: 900, access_token: 'lim_dp_second' });
  });
  try {
    const ref = createKey(false);
    await storeSession(api, ref, grant);
    const Client = sessionClient(api);
    const client = new Client({ baseURL: api, apiKey: null, defaultHeaders: { Authorization: null } });
    const build = (path: string) => client.buildRequest({ method: 'get', path });
    const results = await Promise.all([build('/v1/whoami?x=1'), build('/v1/whoami?x=2')]);
    expect(calls).toHaveBeenCalledTimes(1);
    const ids = new Set<string>();
    for (const result of results) {
      const headers = new Headers(result.req.headers);
      expect(headers.get('Authorization')).toBe('DPoP lim_dp_second');
      const [head, body, sig] = headers.get('DPoP')!.split('.');
      const jwk = JSON.parse(Buffer.from(head, 'base64url').toString()).jwk;
      expect(jwk).toEqual(publicKey({ ...ref, sign: async () => new Uint8Array() }));
      expect(
        verify(
          jwk.kty === 'AKP' ? null : 'sha384',
          Buffer.from(head + '.' + body),
          { key: createPublicKey({ format: 'jwk', key: jwk }), dsaEncoding: 'ieee-p1363' },
          Buffer.from(sig, 'base64url'),
        ),
      ).toBe(true);
      const claims = JSON.parse(Buffer.from(body, 'base64url').toString());
      expect(claims).toMatchObject({
        htm: 'GET',
        htu: api + '/v1/whoami',
        ath: await digest('lim_dp_second'),
      });
      ids.add(claims.jti);
    }
    expect(ids.size).toBe(2);
    await storeSession(api, ref, grant);
    calls.mockResolvedValueOnce(Response.json({ error: 'invalid_grant' }, { status: 400 }));
    const failure = await build('/v1/whoami').catch((error) => error);
    expect(isLoginRequiredError(failure)).toBe(true);
    expect(failure.message).toContain('Run lim login');
    expect(new Headers((await build('https://example.org/v1/whoami')).req.headers).has('Authorization')).toBe(
      false,
    );
  } finally {
    calls.mockRestore();
    dir.mockRestore();
    rmSync(home, { recursive: true, force: true });
  }
});

test.each([200, 503])(
  'loopback validates state and redeems a code only once on status %s',
  async (status) => {
    let exchanges = 0;
    let device: Record<string, string> = {};
    const sessionWriter = jest.fn();
    const login = loginWithOptions({
      apiEndpoint: api,
      consoleEndpoint: api,
      version: 'test',
      localBrowser: true,
      sessionWriter,
      log: () => {},
      telemetry: () => true,
      telemetryUserWriter: () => {},
      anonymousId: 'test',
      opener: async () => {
        await fetch(device.redirect_uri + '?code=bad&state=bad');
        await fetch(device.redirect_uri + '?code=valid&state=' + device.state);
      },
      timeoutMs: 5000,
      fetcher: async (input, init) => {
        if (String(input).endsWith('/sessions')) {
          device = JSON.parse(String(init?.body)).device;
          return Response.json({
            sessionId: 'test',
            phrase: 'test',
            expiresAt: new Date(Date.now() + 5000).toISOString(),
          });
        }
        exchanges++;
        const form = new URLSearchParams(String(init?.body));
        expect(form.get('code')).toBe('valid');
        expect(form.get('redirect_uri')).toBe(device.redirect_uri);
        expect(await digest(form.get('code_verifier')!)).toBe(device.code_challenge);
        if (status === 503) return Response.json({}, { status });
        return Response.json({
          token_type: 'DPoP',
          session_id: 'one',
          expires_in: 900,
          refresh_token: 'lim_dr_test',
          access_token: 'lim_dp_test',
        });
      },
    });
    if (status === 503) await expect(login).rejects.toThrow('new code');
    else await login;
    expect(exchanges).toBe(1);
    expect(sessionWriter).toHaveBeenCalledTimes(status === 503 ? 0 : 1);
  },
);

test('logout removes corrupt files and preserves a concurrent replacement', async () => {
  const home = mkdtempSync(join(os.tmpdir(), 'lim-logout-'));
  const dir = jest.spyOn(os, 'homedir').mockReturnValue(home);
  const grant = {
    token_type: 'DPoP' as const,
    session_id: 'one',
    expires_in: 900,
    refresh_token: 'lim_dr_first',
    access_token: 'lim_dp_first',
  };
  const ref = createKey(false);
  const calls = jest.spyOn(globalThis, 'fetch').mockImplementation(async () => {
    await storeSession(api, ref, { ...grant, refresh_token: 'lim_dr_second' });
    return Response.json({});
  });
  try {
    await storeSession(api, ref, grant);
    await expect(forgetSession(api)).rejects.toThrow('still signed in');
    expect(hasSession(api)).toBe(true);
    const folder = join(home, '.lim', 'sessions');
    const path = join(folder, readdirSync(folder)[0]);
    for (const raw of ['null', '{']) {
      writeFileSync(path, raw);
      expect(await forgetSession(api)).toBe(false);
      expect(hasSession(api)).toBe(false);
    }
    expect(calls).toHaveBeenCalledTimes(1);
  } finally {
    calls.mockRestore();
    dir.mockRestore();
    rmSync(home, { recursive: true, force: true });
  }
});

test('an incompatible key explains how to switch back without starting a new login', () => {
  const runtime = Object.getOwnPropertyDescriptor(process.versions, 'node')!;
  try {
    Object.defineProperty(process.versions, 'node', { ...runtime, value: '20.9.0' });
    const attempt = () =>
      signer({ kind: 'software', ref: 'opaque', jwk: { kty: 'AKP', alg: 'ML-DSA-87', pub: 'public' } });
    expect(attempt).toThrow('Node 24.6');
    try {
      attempt();
    } catch (error) {
      expect(isLoginRequiredError(error)).toBe(false);
    }
  } finally {
    Object.defineProperty(process.versions, 'node', runtime);
  }
});
