import Limrun from '@limrun/api';

const instance = {
  metadata: { id: 'ios_eu_01h', organizationId: 'org', createdAt: '2026-12-16T00:00:00Z' },
  spec: { region: 'eu-north1', inactivityTimeout: '3m', residentialProxy: true },
  status: { state: 'ready' },
};

function recording() {
  const bodies: unknown[] = [];
  const client = new Limrun({
    apiKey: 'key',
    baseURL: 'https://api.example.test',
    fetch: async (_input, init) => {
      bodies.push(JSON.parse(init?.body as string));
      return Response.json(instance);
    },
  });
  return { client, bodies };
}

describe('the residential proxy Limrun runs, on iOS', () => {
  // An API that predates it ignores an unknown field and would start a simulator that leaves directly.
  test('is asked for as a proxy value an older API refuses, never as a field it would ignore', async () => {
    const { client, bodies } = recording();
    const created = await client.iosInstances.create({
      spec: { residentialProxy: true, inactivityTimeout: '5m' },
    });
    expect(bodies).toEqual([{ spec: { proxy: 'limrun/residential', inactivityTimeout: '5m' } }]);
    expect(created.spec.residentialProxy).toBe(true);
  });

  test('left off, a create sends nothing about it', async () => {
    const { client, bodies } = recording();
    await client.iosInstances.create({ spec: { residentialProxy: false, tunnel: 'office' } });
    await client.iosInstances.create({ spec: { tunnel: 'office' } });
    expect(bodies).toEqual([{ spec: { tunnel: 'office' } }, { spec: { tunnel: 'office' } }]);
  });

  test('names an exit country in the same value, and only with the residential proxy', async () => {
    const { client, bodies } = recording();
    await client.iosInstances.create({ spec: { residentialProxy: true, proxyCountry: 'DE' } });
    await client.macosInstances.create({ spec: { residentialProxy: true, proxyCountry: 'US' } });
    expect(bodies).toEqual([
      { spec: { proxy: 'limrun/residential/DE' } },
      { spec: { proxy: 'limrun/residential/US' } },
    ]);
    expect(() => client.iosInstances.create({ spec: { proxy: 'own', proxyCountry: 'DE' } })).toThrow(
      'applies to spec.residentialProxy only',
    );
    expect(() => client.macosInstances.create({ spec: { proxyCountry: 'DE' } })).toThrow(
      'applies to spec.residentialProxy only',
    );
    expect(() =>
      client.iosInstances.create({ spec: { residentialProxy: true, proxyCountry: 'de' } }),
    ).toThrow('two-letter country code');
    expect(bodies).toHaveLength(2);
  });

  test('cannot be combined with a proxy of your own or a tunnel', () => {
    const { client, bodies } = recording();
    expect(() => client.iosInstances.create({ spec: { residentialProxy: true, proxy: 'own' } })).toThrow(
      'cannot be combined',
    );
    expect(() => client.iosInstances.create({ spec: { residentialProxy: true, tunnel: 'office' } })).toThrow(
      'cannot be combined',
    );
    expect(bodies).toEqual([]);
  });
});
