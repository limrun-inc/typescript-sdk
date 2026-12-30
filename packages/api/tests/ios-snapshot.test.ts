import Limrun from '@limrun/api';
import { type IosInstanceCreateParams } from '@limrun/api/resources/ios-instances';

const config = { key: 'myapp-signed-in' };
const wireStatus = { restore: { phase: 'restored' }, save: { phase: 'idle' } };
const wireInstance = {
  metadata: { id: 'ios_1' },
  spec: { region: 'us-west', inactivityTimeout: '3m' },
  status: { state: 'ready', deviceState: wireStatus },
};

function mockClient(body: unknown = wireInstance) {
  const fetch = jest.fn(
    async (_url: unknown, _init?: RequestInit) =>
      new Response(JSON.stringify(body), {
        headers: { 'content-type': 'application/json', 'x-request-id': 'req_123' },
      }),
  );
  return { client: new Limrun({ apiKey: 'key', baseURL: 'https://api.example.test', fetch }), fetch };
}

test.each(['snapshot', 'deviceState'] as const)(
  '%s create configuration uses the existing wire contract',
  async (name) => {
    const { client, fetch } = mockClient();
    const params: IosInstanceCreateParams = { wait: true, spec: { [name]: config, region: 'us-west' } };
    await client.iosInstances.create(params);
    expect(fetch.mock.calls[0]?.[0]).toBe('https://api.example.test/v1/ios_instances?wait=true');
    expect(JSON.parse(fetch.mock.calls[0]?.[1]?.body as string)).toEqual({
      spec: { deviceState: config, region: 'us-west' },
    });
    expect(Object.keys(params.spec!)).toEqual([name, 'region']);
  },
);

test('ambiguous create configuration fails before sending a request', () => {
  const { client, fetch } = mockClient();
  expect(() =>
    client.iosInstances.create({ spec: { snapshot: config, deviceState: { key: 'other' } } }),
  ).toThrow('Use either spec.snapshot or the legacy spec.deviceState, not both.');
  expect(fetch).not.toHaveBeenCalled();
});

test('the create response reports the snapshot status under both names', async () => {
  const { client } = mockClient();
  const { data, response } = await client.iosInstances.create({ spec: { snapshot: config } }).withResponse();
  expect(data.status.snapshot).toEqual(wireStatus);
  expect(data.status.deviceState).toEqual(wireStatus);
  expect(response.status).toBe(200);
});

test('an instance without a snapshot has no snapshot status', async () => {
  const { client } = mockClient({ ...wireInstance, status: { state: 'ready' } });
  const instance = await client.iosInstances.create({});
  expect(instance.status).toEqual({ state: 'ready' });
});
