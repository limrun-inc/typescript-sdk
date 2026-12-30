import Limrun from '@limrun/api';

describe.each([
  ['iosInstances', '/v1/ios_instances'],
  ['androidInstances', '/v1/android_instances'],
] as const)('%s', (resource, path) => {
  test('asks for agent-device and returns where it and T3 Code connect', async () => {
    const status = {
      state: 'ready',
      sidecar: { agentDevice: { url: 'https://device.example.test/agent-device', version: '0.22.0' } },
      adapters: { t3code: { url: 'https://device.example.test/adapters/t3code' } },
    };
    const requests: Array<{ path: string; body: unknown }> = [];
    const client = new Limrun({
      apiKey: 'key',
      baseURL: 'https://api.example.test',
      fetch: async (input, init) => {
        requests.push({ path: new URL(String(input)).pathname, body: JSON.parse(init?.body as string) });
        return Response.json({ metadata: { id: 'instance' }, spec: {}, status });
      },
    });

    const sidecar = { agentDevice: { enabled: true, version: '0.22.0' } };
    const created = await client[resource].create({ spec: { sidecar } });

    expect(requests).toEqual([{ path, body: { spec: { sidecar } } }]);
    expect(created.status.sidecar?.agentDevice?.url).toBe(status.sidecar.agentDevice.url);
    expect(created.status.adapters?.t3code?.url).toBe(status.adapters.t3code.url);
  });
});
