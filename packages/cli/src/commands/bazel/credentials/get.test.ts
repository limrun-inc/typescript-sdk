import fs from 'fs';
import os from 'os';
import path from 'path';

jest.mock('../../../lib/stdin', () => ({ readStdin: async () => Buffer.from('{}') }));

describe('Bazel credential helper', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'lim-bazel-auth-'));
  afterEach(() => {
    jest.restoreAllMocks();
  });
  afterAll(() => fs.rmSync(home, { recursive: true, force: true }));

  it.each([true, false])('uses the workload identity with saved login = %s', async (saved) => {
    jest.replaceProperty(process, 'env', {
      LIMRUN_WORKLOAD_IDENTITY_TOKEN: 'projected',
      STS_URL: 'https://sts.example',
      LIM_API_ENDPOINT: 'https://api.example',
    });
    jest.spyOn(os, 'homedir').mockReturnValue(home);
    const config = await import('../../../lib/config');
    if (saved) config.writeConfig({ 'api-key': 'personal' });
    else config.clearApiKey();
    const requests: string[][] = [];
    jest.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      requests.push([String(url), new Headers(init?.headers).get('authorization') ?? '']);
      return Response.json({
        token: requests.length === 1 ? 'workload' : 'build',
        expiresAt: new Date(Date.now() + 600000).toISOString(),
      });
    });
    const stdout = jest.spyOn(process.stdout, 'write').mockReturnValue(true);
    const { default: Get } = await import('./get');
    await new Get([], {} as never).run();
    expect(requests).toEqual([
      ['https://sts.example/v1/access_tokens', 'Bearer projected'],
      ['https://api.example/v1/access_tokens', 'Bearer workload'],
    ]);
    expect(stdout).toHaveBeenCalledWith(expect.stringContaining('Bearer build'));
  });
});
