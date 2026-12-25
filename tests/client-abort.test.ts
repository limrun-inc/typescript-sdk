import { getEventListeners } from 'events';
import Limrun from '../src';

describe('client AbortSignal handling', () => {
  test('removes the abort listener after each completed request', async () => {
    const controller = new AbortController();
    const client = new Limrun({
      apiKey: 'test-key',
      baseURL: 'https://api.example.test',
      maxRetries: 0,
      fetch: async () => Response.json({ ok: true }),
    });
    for (let i = 0; i < 5; i++) {
      await client.get('/v1/test', { signal: controller.signal });
    }
    expect(getEventListeners(controller.signal, 'abort')).toHaveLength(0);
  });

  test('rejects promptly when aborted during retry backoff', async () => {
    const controller = new AbortController();
    const fetch = jest.fn(async () => {
      return new Response('server error', {
        status: 500,
        headers: { 'retry-after': '10' },
      });
    });
    const client = new Limrun({
      apiKey: 'test-key',
      baseURL: 'https://api.example.test',
      maxRetries: 1,
      fetch,
    });
    const started = Date.now();
    const request = client.get('/v1/test', { signal: controller.signal });
    setTimeout(() => controller.abort(), 30);
    await expect(request).rejects.toBeInstanceOf(Limrun.APIUserAbortError);
    expect(Date.now() - started).toBeLessThan(1000);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  test('does not start a request with an already aborted signal', async () => {
    const controller = new AbortController();
    controller.abort();
    const fetch = jest.fn(async () => Response.json({ ok: true }));
    const client = new Limrun({
      apiKey: 'test-key',
      baseURL: 'https://api.example.test',
      fetch,
    });
    await expect(client.get('/v1/test', { signal: controller.signal })).rejects.toBeInstanceOf(
      Limrun.APIUserAbortError,
    );
    expect(fetch).not.toHaveBeenCalled();
  });
});
