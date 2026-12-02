import http from 'http';
import type { AddressInfo } from 'net';
import Limrun from '../src';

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
