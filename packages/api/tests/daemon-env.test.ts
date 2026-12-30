import http from 'http';
import type { AddressInfo } from 'net';
import { createEnvApi } from '@limrun/api/resources/daemon-client-shared';

describe('instance env', () => {
  let server: http.Server;
  let apiUrl: string;
  const requests: Array<{
    method: string | undefined;
    url: string | undefined;
    auth: string | undefined;
    body: string;
  }> = [];
  let answer: { status: number; body: string };

  beforeAll(async () => {
    server = http.createServer((req, res) => {
      let body = '';
      req.on('data', (chunk) => (body += chunk));
      req.on('end', () => {
        requests.push({ method: req.method, url: req.url, auth: req.headers.authorization, body });
        res.writeHead(answer.status, { 'Content-Type': 'application/json' }).end(answer.body);
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    apiUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));
  beforeEach(() => {
    requests.length = 0;
    answer = { status: 200, body: '{"names":["A","TOKEN"]}' };
  });

  test('setEnv posts the update and resolves with the stored names', async () => {
    const env = createEnvApi({ apiUrl, token: 'control' });
    await expect(env.setEnv({ set: ['TOKEN=secret'], unset: ['OLD'], clear: true })).resolves.toEqual([
      'A',
      'TOKEN',
    ]);
    expect(requests).toEqual([
      {
        method: 'POST',
        url: '/env',
        auth: 'Bearer control',
        body: '{"set":["TOKEN=secret"],"unset":["OLD"],"clear":true}',
      },
    ]);
  });

  test('getEnv reads the names', async () => {
    await expect(createEnvApi({ apiUrl, token: 'control' }).getEnv()).resolves.toEqual(['A', 'TOKEN']);
    expect(requests[0]).toMatchObject({ method: 'GET', url: '/env' });
  });

  test('a refused update fails with the instance answer', async () => {
    answer = { status: 400, body: '{"message":"invalid env: invalid environment variable name \\"1A\\""}' };
    await expect(createEnvApi({ apiUrl, token: 'control' }).setEnv({ set: ['1A=x'] })).rejects.toThrow(
      /400 .*invalid environment variable name/,
    );
  });
});
