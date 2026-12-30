import http from 'http';
import type { AddressInfo } from 'net';
import Limrun, { GradleSnapshotRequestUnavailableError, NotFoundError } from '../src';

type Call = {
  method: string | undefined;
  path: string | undefined;
  accept: string | undefined;
  body: string;
};

/**
 * A snapshot daemon that streams: POST /snapshot answers `answer`, and a GET that accepts
 * text/event-stream gets `events` as `snapshot` events, a keepalive and a comment between them.
 */
async function withStreamingDaemon(
  answer: object,
  events: object[],
  run: (apiUrl: string, calls: Call[]) => Promise<void>,
) {
  const calls: Call[] = [];
  const server = http.createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(Buffer.from(chunk));
    calls.push({
      method: req.method,
      path: req.url,
      accept: req.headers.accept,
      body: Buffer.concat(chunks).toString(),
    });
    if (req.url !== '/snapshot') {
      res.statusCode = 404;
      res.end();
      return;
    }
    if (req.method === 'POST') {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(answer));
      return;
    }
    res.setHeader('Content-Type', 'text/event-stream');
    res.write(': keepalive\n\n');
    events.forEach((event, i) =>
      res.write(`id: ${i + 1}\nevent: snapshot\ndata: ${JSON.stringify(event)}\n\n`),
    );
    // The daemon keeps the stream open; the client closes it once the restore ended.
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    await run(`http://127.0.0.1:${(server.address() as AddressInfo).port}`, calls);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

const encryptionKey = Buffer.alloc(32, 7).toString('base64');

test('a Gradle restore follows the stream, with download progress, and polls nothing', async () => {
  const save = { phase: 'idle' };
  await withStreamingDaemon(
    { restore: { phase: 'downloading' }, save },
    [
      { restore: { phase: 'downloading' }, save },
      { restore: { phase: 'downloading', key: 'app', bytes: 100, doneBytes: 40 }, save },
      { restore: { phase: 'restored', key: 'app', bytes: 100, doneBytes: 100 }, save },
    ],
    async (apiUrl, calls) => {
      const lim = new Limrun({ apiKey: 'management-key' });
      const client = await lim.gradleInstances.createClient({ apiUrl, token: 'gradle-token' });
      const updates: string[] = [];
      const result = await client.restoreSnapshot({
        key: 'app',
        encryptionKey,
        onUpdate: (s) => updates.push(`${s.restore.phase} ${s.restore.doneBytes ?? 0}`),
      });
      expect(result.restore).toEqual({
        phase: 'restored',
        matchedKey: 'app',
        bytes: 100,
        doneBytes: 100,
      });
      expect(updates).toEqual(['downloading 0', 'downloading 40', 'restored 100']);
      expect(calls.map((c) => c.method)).toEqual(['POST', 'GET']);
      expect(calls[1]!.accept).toBe('text/event-stream');
      expect(JSON.parse(calls[0]!.body)).toEqual({ key: 'app', encryptionKey });
    },
  );
});

test('a stream that breaks is opened again, and a missing status is not an older image', async () => {
  const save = { phase: 'idle' };
  let gets = 0;
  const server = http.createServer(async (req, res) => {
    for await (const _ of req);
    res.setHeader('Content-Type', req.method === 'POST' ? 'application/json' : 'text/event-stream');
    if (req.method === 'POST') {
      res.end(JSON.stringify({ restore: { phase: 'downloading' }, save }));
      return;
    }
    gets++;
    if (gets === 1) {
      // The connection drops mid-stream, as a proxy that times out would drop it.
      res.write(
        `event: snapshot\ndata: ${JSON.stringify({
          restore: { phase: 'downloading', doneBytes: 5 },
          save,
        })}\n\n`,
      );
      setTimeout(() => res.socket?.destroy(), 20);
      return;
    }
    res.end(
      `event: snapshot\ndata: ${JSON.stringify({ restore: { phase: 'restored', key: 'app' }, save })}\n\n`,
    );
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const apiUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    const lim = new Limrun({ apiKey: 'management-key' });
    const client = await lim.gradleInstances.createClient({ apiUrl, token: 'gradle-token' });
    const result = await client.restoreSnapshot({ key: 'app' });
    expect(result.restore.phase).toBe('restored');
    expect(gets).toBe(2);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  // POST /snapshot took the request, so a 404 on the status that follows is the instance's error.
  const gone = http.createServer(async (req, res) => {
    for await (const _ of req);
    if (req.method === 'POST') {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ restore: { phase: 'downloading' }, save }));
      return;
    }
    res.statusCode = 404;
    res.end();
  });
  await new Promise<void>((resolve) => gone.listen(0, '127.0.0.1', resolve));
  try {
    const lim = new Limrun({ apiKey: 'management-key' });
    const client = await lim.gradleInstances.createClient({
      apiUrl: `http://127.0.0.1:${(gone.address() as AddressInfo).port}`,
      token: 'gradle-token',
    });
    const error = await client.restoreSnapshot({ key: 'app' }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(GradleSnapshotRequestUnavailableError);
    expect(error).not.toBeInstanceOf(NotFoundError);
  } finally {
    gone.closeAllConnections();
    await new Promise<void>((resolve) => gone.close(() => resolve()));
  }
});
