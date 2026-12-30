import http from 'node:http';
import type { AddressInfo } from 'node:net';
import Limrun, { SnapshotSaveGoneError, type InstanceSnapshotSave } from '@limrun/api';

type Frame = [event: string, state: InstanceSnapshotSave];

const servers: http.Server[] = [];
afterEach(() => {
  for (const server of servers.splice(0)) {
    server.closeAllConnections();
    server.close();
  }
});

/**
 * A director that streams frames, and answers 404 once the stream ended, as for a gone instance.
 * Reading the instance itself answers with `recorded` as its status.
 */
async function serve(
  frames: Frame[] | 'gone',
  recorded: object = {},
): Promise<{ client: Limrun; paths: string[] }> {
  const paths: string[] = [];
  let ended = frames === 'gone';
  const server = http.createServer((req, res) => {
    paths.push(`${req.headers.accept} ${req.headers.authorization} ${req.url}`);
    if (!req.url!.endsWith('/snapshot')) {
      const body = JSON.stringify({ status: { state: 'terminated', ...recorded } });
      res.writeHead(200, { 'content-type': 'application/json' }).end(body);
      return;
    }
    if (ended || frames === 'gone') {
      res.writeHead(404, { 'content-type': 'application/json' }).end('{"message":"not found"}');
      return;
    }
    ended = true;
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    for (const [event, state] of frames) res.write(`event: ${event}\ndata: ${JSON.stringify(state)}\n\n`);
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return { client: new Limrun({ apiKey: 'key', baseURL: `http://127.0.0.1:${port}` }), paths };
}

describe.each([
  ['iosInstances', 'ios_instances'],
  ['macosInstances', 'macos_instances'],
  ['windowsInstances', 'windows_instances'],
  ['chromeInstances', 'chrome_instances'],
] as const)('%s.followSnapshot', (resource, route) => {
  test('reports each step once and resolves with the outcome', async () => {
    const { client, paths } = await serve([
      ['snapshot', {}],
      ['snapshot', { save: { phase: 'uploading' } }],
      ['snapshot', { save: { phase: 'uploading' } }],
      ['snapshot', { save: { phase: 'failed', reason: 'transport' } }],
    ]);
    const seen: Array<string | undefined> = [];
    const onOpen = jest.fn();
    const result = await client[resource].followSnapshot('id_1', {
      onOpen,
      onUpdate: ({ save }) => seen.push(save?.phase),
    });
    expect(result).toEqual({ snapshot: { save: { phase: 'failed', reason: 'transport' } }, gone: false });
    expect(seen).toEqual([undefined, 'uploading', 'failed']);
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(paths).toEqual([`text/event-stream Bearer key /v1/${route}/id_1/snapshot`]);
  });
});

test('an instance that leaves before its save ended resolves as gone, with what was seen', async () => {
  const uploading = { save: { phase: 'uploading' } };
  const { client } = await serve([
    ['snapshot', uploading],
    ['gone', uploading],
  ]);
  expect(await client.chromeInstances.followSnapshot('id_1')).toEqual({ snapshot: uploading, gone: true });
});

test.each([
  ['iosInstances', 'deviceState', 'saved'],
  ['chromeInstances', 'snapshot', 'published'],
] as const)(
  '%s.followSnapshot reads the recorded outcome of an instance that is gone',
  async (resource, field, phase) => {
    const recorded = { [field]: { save: { phase } } };
    const want = { snapshot: { save: { phase } }, gone: false };

    const late = await serve('gone', recorded);
    expect(await late.client[resource].followSnapshot('id_1')).toEqual(want);

    const uploading = { save: { phase: 'uploading' } };
    const cutShort = await serve([['gone', uploading]], recorded);
    expect(await cutShort.client[resource].followSnapshot('id_1')).toEqual(want);
  },
);

test('an iOS instance carries its snapshot status when read', async () => {
  const deviceState = { restore: { phase: 'restored' }, save: { phase: 'saved' } };
  const { client } = await serve('gone', { deviceState });
  expect((await client.iosInstances.get('id_1')).status.snapshot).toEqual(deviceState);
});

test('an instance that is already gone rejects instead of retrying to the timeout', async () => {
  const { client } = await serve('gone');
  await expect(client.chromeInstances.followSnapshot('id_1')).rejects.toThrow(SnapshotSaveGoneError);
});

test('reading the recorded outcome ends at the timeout', async () => {
  const server = http.createServer((req, res) => {
    // The instance itself never answers.
    if (req.url!.endsWith('/snapshot')) res.writeHead(404).end();
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  const client = new Limrun({ apiKey: 'key', baseURL: `http://127.0.0.1:${port}` });
  await expect(client.iosInstances.followSnapshot('id_1', { timeoutMs: 300 })).rejects.toThrow(
    SnapshotSaveGoneError,
  );
});
