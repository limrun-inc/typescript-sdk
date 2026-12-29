import { saveInstanceCache, type LastAndroidInstance } from './config';
import { resolveAndroidConnection } from './instance-client-factory';

jest.mock('./config', () => ({ ...jest.requireActual('./config'), saveInstanceCache: jest.fn() }));

const ID = 'android_euna_01m02anjqredzr42pcn8s8jx90';
const API_URL = `https://node.example/v1/${ID}/api`;
const HOUR = 3600;

function instanceToken(secondsLeft: number): string {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const exp = Math.floor(Date.now() / 1000) + secondsLeft;
  return `lim_st_${encode({ alg: 'EdDSA' })}.${encode({ iss: 'limrun', exp })}.signature`;
}

function api(token: string) {
  const get = jest.fn(async (_id: string, _lookup?: { timeout: number }) => ({
    metadata: { id: ID },
    status: { apiUrl: API_URL, token },
  }));
  return { get, lim: { androidInstances: { get } } as never };
}

const remembered: LastAndroidInstance = {
  id: ID,
  type: 'android',
  apiUrl: API_URL,
  metadata: { id: ID } as never,
};

afterEach(() => {
  jest.useRealTimers();
});

test('a connection keeps its token until it is about to expire, then asks the API once and remembers the new one', async () => {
  const held = instanceToken(HOUR);
  const fresh = instanceToken(13 * HOUR);
  const { get, lim } = api(fresh);
  const { token } = await resolveAndroidConnection(lim, { ...remembered, token: held });
  if (typeof token !== 'function') throw new Error('expected a token that renews');

  expect(await token()).toBe(held);
  expect(get).not.toHaveBeenCalled();

  jest.useFakeTimers({ now: Date.now() + (HOUR - 30) * 1000 });
  expect(await Promise.all([token(), token()])).toEqual([fresh, fresh]);
  expect(await token()).toBe(fresh);
  expect(get).toHaveBeenCalledTimes(1);
  // The SDK waits 30 seconds for a token, so a lookup that outlasts it would fail every reconnect.
  expect(get.mock.calls[0]![1]?.timeout).toBeLessThan(30_000);
  expect(saveInstanceCache).toHaveBeenCalledWith(ID, expect.objectContaining({ token: fresh }));
});

test('a target set by URL and token keeps its token, because its user may have no login', async () => {
  const { get, lim } = api(instanceToken(HOUR));
  const expired = instanceToken(-HOUR);
  const connection = await resolveAndroidConnection(lim, {
    id: ID,
    type: 'android',
    apiUrl: API_URL,
    token: expired,
  });
  expect(connection.token).toBe(expired);
  expect(get).not.toHaveBeenCalled();
});
