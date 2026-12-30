import Limrun from '@limrun/api';

type Call = { path: string; method: string; body: unknown };

function client(calls: Call[]) {
  return new Limrun({
    apiKey: 'org-key',
    baseURL: 'https://api.example.test',
    fetch: async (input, init) => {
      const path = new URL(input.toString()).pathname;
      const method = init?.method ?? 'GET';
      calls.push({ path, method, body: init?.body ? JSON.parse(init.body as string) : undefined });
      if (path === '/v1/whoami')
        return Response.json({ type: 'organization', organization: { id: 'org_1' } });
      if (method === 'DELETE') return new Response(null, { status: 204 });
      return Response.json({ proxies: [], id: 'proxy_1' });
    },
  });
}

test('a proxy is created in the caller organization with secret references as given', async () => {
  const calls: Call[] = [];
  const body = {
    name: 'residential',
    url: 'https://gate.example.com:7000',
    usernameSecret: 'name/provider/username',
    domains: ['*'],
  };
  await client(calls).proxies.create(body);
  expect(calls).toEqual([
    { path: '/v1/whoami', method: 'GET', body: undefined },
    { path: '/v1/organizations/org_1/proxies', method: 'POST', body },
  ]);
});

test('a named organization is used as given, for every proxy operation', async () => {
  const calls: Call[] = [];
  const proxies = client(calls).proxies;
  const options = { organizationId: 'org_2' };
  await proxies.list(options);
  await proxies.update('proxy_1', { domains: ['example.com'] }, options);
  await proxies.delete('proxy_1', options);
  expect(calls).toEqual([
    { path: '/v1/organizations/org_2/proxies', method: 'GET', body: undefined },
    { path: '/v1/organizations/org_2/proxies/proxy_1', method: 'PATCH', body: { domains: ['example.com'] } },
    { path: '/v1/organizations/org_2/proxies/proxy_1', method: 'DELETE', body: undefined },
  ]);
});

test('a credential without an organization is asked for one', async () => {
  const user = new Limrun({
    apiKey: 'user-key',
    baseURL: 'https://api.example.test',
    fetch: async () => Response.json({ type: 'user', user: { id: 'user_1' } }),
  });
  await expect(user.proxies.list()).rejects.toThrow('Provide organizationId');
});
