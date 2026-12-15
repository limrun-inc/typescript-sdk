import Limrun from '@limrun/api';

const instance = {
  metadata: { id: 'chrome_eu_01h', organizationId: 'org', createdAt: '2026-12-14T00:00:00Z' },
  spec: { region: 'region-1', inactivityTimeout: '3m' },
  status: {
    state: 'ready',
    apiUrl: 'https://node.example/v1/chrome_eu_01h/api',
    endpointWebSocketUrl: 'wss://node.example/v1/chrome_eu_01h/endpointWebSocket',
    streamToken: 'stream',
  },
};

test('Chrome instances use their own routes, query params and conditional update', async () => {
  const calls: Array<{ url: URL; method: string; headers: Headers; body: unknown }> = [];
  const client = new Limrun({
    apiKey: 'key',
    baseURL: 'https://api.example.test',
    fetch: async (input, init) => {
      const url = new URL(input.toString());
      const method = init?.method ?? 'GET';
      calls.push({
        url,
        method,
        headers: new Headers(init?.headers),
        body: init?.body ? JSON.parse(init.body as string) : undefined,
      });
      if (method === 'DELETE' || method === 'PATCH') return new Response(null, { status: 204 });
      if (method === 'GET' && url.pathname === '/v1/chrome_instances') {
        // One page: the request for the page after it gets nothing.
        return Response.json(url.searchParams.has('startingAfter') ? [] : [instance]);
      }
      return Response.json(instance);
    },
  });

  await client.chromeInstances.create({
    wait: true,
    reuseIfExists: true,
    metadata: { name: 'u/u1/chrome', labels: { env: 'test' } },
    spec: { inactivityTimeout: '5m', jurisdiction: 'eu' },
  });

  const listed = [];
  for await (const item of client.chromeInstances.list({ state: 'ready', labelSelector: 'env=test' })) {
    listed.push(item.metadata.id);
  }
  expect(listed).toEqual(['chrome_eu_01h']);

  await client.chromeInstances.get('chrome_eu_01h');
  await client.chromeInstances.update('chrome_eu_01h', {
    ifMatch: '"v1"',
    spec: { role: { permissions: [] } },
  });
  await client.chromeInstances.delete('chrome_eu_01h');

  expect(calls.map((call) => `${call.method} ${call.url.pathname}`)).toEqual([
    'POST /v1/chrome_instances',
    'GET /v1/chrome_instances',
    'GET /v1/chrome_instances',
    'GET /v1/chrome_instances/chrome_eu_01h',
    'PATCH /v1/chrome_instances/chrome_eu_01h',
    'DELETE /v1/chrome_instances/chrome_eu_01h',
  ]);
  expect(calls[0]!.url.searchParams.get('wait')).toBe('true');
  expect(calls[0]!.url.searchParams.get('reuseIfExists')).toBe('true');
  expect(calls[0]!.body).toEqual({
    metadata: { name: 'u/u1/chrome', labels: { env: 'test' } },
    spec: { inactivityTimeout: '5m', jurisdiction: 'eu' },
  });
  expect(calls[1]!.url.searchParams.get('state')).toBe('ready');
  expect(calls[1]!.url.searchParams.get('labelSelector')).toBe('env=test');
  expect(calls[2]!.url.searchParams.get('startingAfter')).toBe('chrome_eu_01h');
  expect(calls[4]!.headers.get('if-match')).toBe('"v1"');
  expect(calls[4]!.body).toEqual({ spec: { role: { permissions: [] } } });
});
