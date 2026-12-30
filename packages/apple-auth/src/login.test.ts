// @vitest-environment node
import { beforeEach, expect, test, vi } from 'vitest';
import { AppleRelayError } from './relay';
import { startBrowserOwnedAppleIDLogin } from './login';

const relay = vi.hoisted(() => ({
  relaySessionId: '0123456789abcdef0123456789abcdef',
  request: vi.fn(),
  close: vi.fn(),
}));
vi.mock('./relay', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./relay')>()),
  openAppleRelayWebSocket: vi.fn().mockResolvedValue(relay),
}));
vi.mock('./gsa-srp', () => {
  let clients = 0;
  return {
    AppleGsaSrpClient: class {
      private readonly key = `key-${++clients}`;
      async init() {
        return { a: this.key };
      }
      async complete() {
        return { m1: `proof-for-${this.key}` };
      }
    },
  };
});
const input = {
  registryApiUrl: 'https://registry.example.com',
  accountName: 'test@example.com',
  password: 'test-password',
};
beforeEach(() => vi.clearAllMocks());

test('failed login preserves the support reference after closing the relay', async () => {
  relay.request
    .mockResolvedValueOnce({ status: 200, body: {} })
    .mockResolvedValueOnce({ status: 401, rawBody: '{"serviceErrors":[{"code":"-20209"}]}' });
  await expect(startBrowserOwnedAppleIDLogin(input)).rejects.toMatchObject({
    name: 'Error',
    relaySessionId: relay.relaySessionId,
  });
  expect(relay.close).toHaveBeenCalledOnce();
});

test('two-factor failures retain the same reference', async () => {
  relay.request
    .mockResolvedValueOnce({ status: 200, body: {} })
    .mockResolvedValueOnce({ status: 409 })
    .mockResolvedValueOnce({ status: 200, body: {} })
    .mockResolvedValueOnce({ status: 401 });
  const login = await startBrowserOwnedAppleIDLogin(input);
  await expect(login.finishTwoFactor('123456')).rejects.toMatchObject({
    name: 'Error',
    relaySessionId: relay.relaySessionId,
  });
});

test('transport errors retain their original reference', async () => {
  const failure = new AppleRelayError('Connection closed', relay.relaySessionId);
  relay.request.mockRejectedValueOnce(failure);
  await expect(startBrowserOwnedAppleIDLogin(input)).rejects.toBe(failure);
});

const initRefusal = { status: 400, body: { serviceErrors: [{ code: '-900007' }] } };

test('a refused first init is sent once more with a new key, which the proof then uses', async () => {
  relay.request
    .mockResolvedValueOnce(initRefusal)
    .mockResolvedValueOnce({ status: 200, body: {} })
    .mockResolvedValueOnce({ status: 200, body: {} });
  const login = await startBrowserOwnedAppleIDLogin(input);
  expect(login.requiresTwoFactor).toBe(false);
  const [first, second, complete] = relay.request.mock.calls;
  expect([first[0], second[0], complete[0]]).toEqual(['srpInit', 'srpInit', 'srpComplete']);
  expect(second[1].a).not.toBe(first[1].a);
  expect(complete[1].m1).toBe(`proof-for-${second[1].a}`);
  expect(relay.close).not.toHaveBeenCalled();
});

test('a second refusal ends the login', async () => {
  relay.request.mockResolvedValueOnce(initRefusal).mockResolvedValueOnce(initRefusal);
  await expect(startBrowserOwnedAppleIDLogin(input)).rejects.toThrow('Apple SRP init failed: HTTP 400');
  expect(relay.request).toHaveBeenCalledTimes(2);
  expect(relay.close).toHaveBeenCalledOnce();
});

test.each([
  ['another code', { status: 400, body: { serviceErrors: [{ code: '-20101' }] } }],
  ['another status', { ...initRefusal, status: 503 }],
  ['a body that is not JSON', { status: 400, rawBody: 'Bad Request' }],
])('an init refused with %s is not repeated', async (_, response) => {
  relay.request.mockResolvedValueOnce(response);
  await expect(startBrowserOwnedAppleIDLogin(input)).rejects.toThrow('Apple SRP init failed');
  expect(relay.request).toHaveBeenCalledOnce();
});
