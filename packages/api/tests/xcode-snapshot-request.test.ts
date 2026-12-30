import http from 'http';
import type { AddressInfo } from 'net';
import Limrun, { NotFoundError, XcodeSnapshotRequestUnavailableError } from '../src';
import { isDirectInstanceHttpError } from '../src/internal/direct-instance-errors';

type DaemonCall = {
  method: string | undefined;
  path: string | undefined;
  auth: string | undefined;
  body: string;
};

/** limbuild, recording requests and answering each with the next status and body. */
async function withDaemon(
  answers: Array<{ status: number; body: string }>,
  run: (apiUrl: string, calls: DaemonCall[]) => Promise<void>,
) {
  const calls: DaemonCall[] = [];
  const server = http.createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(Buffer.from(chunk));
    calls.push({
      method: req.method,
      path: req.url,
      auth: req.headers.authorization,
      body: Buffer.concat(chunks).toString(),
    });
    const answer = answers.shift() ?? { status: 500, body: 'unexpected request' };
    res.statusCode = answer.status;
    res.end(answer.body);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    await run(`http://127.0.0.1:${(server.address() as AddressInfo).port}`, calls);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

const encryptionKey = Buffer.alloc(32, 7).toString('base64');

test('the key goes to limbuild alone, and its report reads like getSnapshot', async () => {
  const save = { phase: 'idle' };
  const answers = [
    { restore: { phase: 'restoring' }, save },
    { restore: { phase: 'extracting', key: 'myapp-main', source: 'direct' }, save },
    { restore: { phase: 'restored', key: 'myapp-main', source: 'direct', bytes: 2048 }, save },
  ].map((report) => ({ status: 200, body: JSON.stringify(report) }));
  await withDaemon(answers, async (apiUrl, calls) => {
    const lim = new Limrun({ apiKey: 'management-key' });
    const client = await lim.xcodeInstances.createClient({ apiUrl, token: 'xcode-token' });
    const updates: string[] = [];
    const result = await client.restoreSnapshot({
      encryptionKey,
      onUpdate: (snapshot) => updates.push(snapshot.restore.phase),
    });
    // Director names the same phases and sources this way when it mirrors the report.
    expect(result).toEqual({
      restore: { phase: 'restored', matchedKey: 'myapp-main', source: 'tigris', bytes: 2048 },
      save,
    });
    expect(updates).toEqual(['placing', 'materializing', 'restored']);
    const read = { method: 'GET', path: '/snapshot', auth: 'Bearer xcode-token', body: '' };
    expect(calls).toEqual([
      {
        method: 'POST',
        path: '/snapshot',
        auth: 'Bearer xcode-token',
        body: JSON.stringify({ encryptionKey }),
      },
      read,
      read,
    ]);
  });
});

test("the save's key reads as getCache's cacheKey", async () => {
  const report = {
    restore: { phase: 'restored', key: 'myapp-main' },
    save: { phase: 'published', key: 'myapp-main', reason: 'save_deadline' },
  };
  await withDaemon([{ status: 200, body: JSON.stringify(report) }], async (apiUrl) => {
    const lim = new Limrun({ apiKey: 'management-key' });
    const client = await lim.xcodeInstances.createClient({ apiUrl, token: 'xcode-token' });
    const result = await client.restoreSnapshot({ encryptionKey });
    expect(result.save).toEqual({
      phase: 'published',
      snapshotKey: 'myapp-main',
      reason: 'publish_deadline',
    });
  });
});

test('a restore that failed on the key ends the wait with its reason', async () => {
  const report = { restore: { phase: 'failed', reason: 'key_mismatch' }, save: { phase: 'idle' } };
  await withDaemon([{ status: 200, body: JSON.stringify(report) }], async (apiUrl) => {
    const lim = new Limrun({ apiKey: 'management-key' });
    const client = await lim.xcodeInstances.createClient({ apiUrl, token: 'xcode-token' });
    const result = await client.restoreSnapshot({ encryptionKey });
    expect(result.restore).toEqual({ phase: 'failed', reason: 'key_mismatch' });
  });
});

test("limbuild's refusal carries its status and never the key", async () => {
  await withDaemon(
    [{ status: 409, body: 'the instance already holds another encryption key\n' }],
    async (apiUrl) => {
      const lim = new Limrun({ apiKey: 'management-key' });
      const client = await lim.xcodeInstances.createClient({ apiUrl, token: 'xcode-token' });
      const err = await client.restoreSnapshot({ encryptionKey }).catch((e: unknown) => e);
      expect(isDirectInstanceHttpError(err, 409)).toBe(true);
      expect((err as Error).message).not.toContain(encryptionKey);
    },
  );
});

// An image from before encrypted Xcode snapshots serves GET /snapshot only, so it answers 405.
test.each([404, 405])('a %i from an older image is unavailable, not a gone instance', async (status) => {
  await withDaemon([{ status, body: '' }], async (apiUrl) => {
    const lim = new Limrun({ apiKey: 'management-key' });
    const client = await lim.xcodeInstances.createClient({ apiUrl, token: 'xcode-token' });
    const err = await client.restoreSnapshot({ encryptionKey }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(XcodeSnapshotRequestUnavailableError);
    expect(err).not.toBeInstanceOf(NotFoundError);
  });
});
