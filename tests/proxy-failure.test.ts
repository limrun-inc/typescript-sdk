import Limrun, { proxyFailureMessage } from '@limrun/api';

test.each(['ProxyFailed', 'Other'])('a refused create reports %s without retrying', async (reason) => {
  const message = 'The proxy rejected authentication.';
  const fetch = jest.fn(async () => Response.json({ reason, message }, { status: 422 }));
  const client = new Limrun({ apiKey: 'key', baseURL: 'https://api.example.test', fetch });
  const failure = await client.macosInstances
    .create({ wait: true, spec: { proxy: 'home' } })
    .catch((error: unknown) => error);
  expect(failure).toBeInstanceOf(Limrun.UnprocessableEntityError);
  expect(proxyFailureMessage(failure)).toBe(reason === 'ProxyFailed' ? message : undefined);
  expect(fetch).toHaveBeenCalledTimes(1);
});
