import fs from 'fs';
import os from 'os';
import path from 'path';
import Limrun, { WindowsSnapshotUnavailableError } from '@limrun/api';

const instance = {
  metadata: { id: 'windows_eu_01h', organizationId: 'org', createdAt: '2026-12-06T00:00:00Z' },
  spec: { region: 'region-1', inactivityTimeout: '3m' },
  status: {
    state: 'ready',
    endpointWebSocketUrl: 'wss://node.example/v1/windows_eu_01h/endpointWebSocket',
    streamToken: 'stream',
  },
};

test('Windows instances use their own routes, query params and conditional update', async () => {
  const calls: Array<{ url: URL; method: string; headers: Headers; body: unknown }> = [];
  const client = new Limrun({
    apiKey: 'key',
    baseURL: 'https://api.example.test',
    fetch: async (input, init) => {
      const url = new URL(input.toString());
      const method = init?.method ?? 'GET';
      calls.push({
        url,
        method,
        headers: new Headers(init?.headers),
        body: init?.body ? JSON.parse(init.body as string) : undefined,
      });
      if (method === 'DELETE' || method === 'PATCH') return new Response(null, { status: 204 });
      if (method === 'GET' && url.pathname === '/v1/windows_instances') {
        // One page: the request for the page after it gets nothing.
        return Response.json(url.searchParams.has('startingAfter') ? [] : [instance]);
      }
      return Response.json(instance);
    },
  });

  await client.windowsInstances.create({
    wait: true,
    reuseIfExists: true,
    metadata: { name: 'u/u1/win', labels: { env: 'test' } },
    spec: { inactivityTimeout: '5m', jurisdiction: 'eu' },
  });

  const listed = [];
  for await (const item of client.windowsInstances.list({ state: 'ready', labelSelector: 'env=test' })) {
    listed.push(item.metadata.id);
  }
  expect(listed).toEqual(['windows_eu_01h']);

  await client.windowsInstances.get('windows_eu_01h');
  await client.windowsInstances.update('windows_eu_01h', {
    ifMatch: '"v1"',
    spec: { role: { permissions: [] } },
  });
  await client.windowsInstances.delete('windows_eu_01h');

  expect(calls.map((call) => `${call.method} ${call.url.pathname}`)).toEqual([
    'POST /v1/windows_instances',
    'GET /v1/windows_instances',
    'GET /v1/windows_instances',
    'GET /v1/windows_instances/windows_eu_01h',
    'PATCH /v1/windows_instances/windows_eu_01h',
    'DELETE /v1/windows_instances/windows_eu_01h',
  ]);
  expect(calls[0]!.url.searchParams.get('wait')).toBe('true');
  expect(calls[0]!.url.searchParams.get('reuseIfExists')).toBe('true');
  expect(calls[0]!.body).toEqual({
    metadata: { name: 'u/u1/win', labels: { env: 'test' } },
    spec: { inactivityTimeout: '5m', jurisdiction: 'eu' },
  });
  expect(calls[1]!.url.searchParams.get('state')).toBe('ready');
  expect(calls[1]!.url.searchParams.get('labelSelector')).toBe('env=test');
  expect(calls[2]!.url.searchParams.get('startingAfter')).toBe('windows_eu_01h');
  expect(calls[4]!.headers.get('if-match')).toBe('"v1"');
  expect(calls[4]!.body).toEqual({ spec: { role: { permissions: [] } } });
});

describe('Windows client', () => {
  let server: import('http').Server;
  let signaling: import('ws').WebSocketServer;
  let portForward: import('ws').WebSocketServer;
  let apiUrl: string;
  const forwards: Array<{ url: string; auth?: string }> = [];
  const requests: Array<{ method: string; path: string; auth?: string; body: unknown }> = [];
  const signals: Array<Record<string, unknown>> = [];
  // Whether the instance's image keeps disk snapshots.
  let keepsSnapshots = true;
  // Whether the instance restores the keys it was created with when a request names none.
  let restoresCreateKeys = true;

  // Notepad as the instance's UI Automation tree has it.
  const editor = {
    ControlType: 'Document',
    LocalizedControlType: 'document',
    Name: 'Text Editor',
    AutomationId: '15',
    ClassName: 'Edit',
    Value: '',
    IsEnabled: true,
    HasKeyboardFocus: true,
    ProcessId: 4140,
    actions: ['setValue'],
    frame: { x: 58, y: 101, width: 684, height: 400 },
    children: [],
  };
  const notepad = {
    ControlType: 'Window',
    LocalizedControlType: 'window',
    Name: 'Untitled - Notepad',
    ClassName: 'Notepad',
    WindowVisualState: 'Maximized',
    IsEnabled: true,
    ProcessId: 4140,
    actions: ['raise', 'setWindowState'],
    frame: { x: 0, y: 0, width: 1280, height: 760 },
    children: [editor],
  };

  // Replies to a signaling command with the fields the instance answers it with.
  const reply = (ws: import('ws').WebSocket, msg: Record<string, any>) => {
    const send = (m: Record<string, unknown>) =>
      ws.send(JSON.stringify({ type: `${msg['type']}Result`, ...m }));
    const id = msg['id'];
    switch (msg['type']) {
      case 'enableSsh':
        return send({ id, user: 'limrun', port: 22 });
      case 'appInstallation':
        // An installer that added no app the guest can list answers an empty ID.
        return send({
          id,
          url: msg['url'],
          assetName: msg['assetName'],
          bundleId: msg['url']?.endsWith('driver.msi') ? '' : 'C:\\App\\app.exe',
        });
      case 'startVideoRecordingSession':
      case 'stopVideoRecordingSession':
        return send({ id, recordingId: msg['recordingId'] ?? 'rec-1' });
      case 'elementTree':
        return send({ id, json: JSON.stringify([notepad]) });
      case 'focusedElement':
        return send({ id, json: JSON.stringify(editor) });
      case 'axPerform':
        if (msg['action'] === 'findText') return send({ id, ranges: [{ location: 6, length: 4 }] });
        if (msg['action'] === 'listMenuItems')
          return send({ id, menu: [{ title: 'Word Wrap', enabled: true, checked: true, children: [] }] });
        return send({ id, element: editor });
      default:
        return send({ id });
    }
  };

  beforeAll(async () => {
    const http = await import('http');
    const { WebSocketServer } = await import('ws');
    server = http.createServer((req, res) => {
      let raw = '';
      req.on('data', (chunk) => (raw += chunk));
      req.on('end', () => {
        let body: unknown;
        try {
          body = raw ? JSON.parse(raw) : undefined;
        } catch {
          body = raw;
        }
        requests.push({
          method: req.method!,
          path: req.url!,
          ...(req.headers.authorization && { auth: req.headers.authorization }),
          body,
        });
        if (req.url === '/snapshot' && !keepsSnapshots) {
          res.statusCode = 404;
          res.end('this instance keeps no disk snapshots\n');
        } else if (req.url === '/snapshot' && req.method === 'POST') {
          res.setHeader('Content-Type', 'application/json');
          const { key, restoreKeys } = body as { key?: string; restoreKeys?: string[] };
          const restores = key !== undefined || restoreKeys !== undefined || restoresCreateKeys;
          res.end(
            JSON.stringify({
              restore: { phase: restores ? 'resolving' : 'disabled' },
              save: { phase: 'idle' },
            }),
          );
        } else if (req.url === '/snapshot') {
          const save = { phase: 'idle', key: 'my-win' };
          const events = [
            { restore: { phase: 'downloading', key: 'my-win', bytes: 10, doneBytes: 4 }, save },
            { restore: { phase: 'extracting', key: 'my-win', bytes: 10, doneBytes: 10 }, save },
            {
              restore: {
                phase: 'restored',
                key: 'my-win',
                matchKind: 'prefix_hit',
                bytes: 10,
                doneBytes: 10,
              },
              save,
            },
          ];
          res.setHeader('Content-Type', 'text/event-stream');
          res.end(
            events.map((e, i) => `id: ${i + 1}\nevent: snapshot\ndata: ${JSON.stringify(e)}\n\n`).join(''),
          );
        } else if (req.url === '/exec') {
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ execId: 'run-1' }));
        } else if (req.url!.startsWith('/exec/run-1/events')) {
          res.setHeader('Content-Type', 'text/event-stream');
          res.end(
            'id: 0\nevent: command\ndata: Get-Date\n\n' +
              'id: 1\nevent: stdout\ndata: Friday\n\n' +
              'id: 2\nevent: exitCode\ndata: 0\n\n',
          );
        } else if (req.url === '/agent/exec' && (body as { command: string }).command === 'exit 3') {
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ exitCode: 3, stdout: 'out\r\n', stderr: '' }));
        } else if (req.url === '/agent/exec') {
          // A failed call into the guest answers plain text.
          res.statusCode = 502;
          res.end('agent: no_session: no user is logged on\n');
        } else if (req.url === '/files?name=recording_rec-1.mp4') {
          res.setHeader('Content-Type', 'video/mp4');
          res.end('mp4');
        } else if (req.url === '/trusted-cas') {
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ sha256: 'ab'.repeat(32) }));
        } else {
          res.statusCode = 404;
          res.end();
        }
      });
    });
    // One server answers both WebSocket routes, as the instance does.
    signaling = new WebSocketServer({ noServer: true });
    portForward = new WebSocketServer({ noServer: true });
    server.on('upgrade', (req, socket, head) => {
      const route = new URL(req.url!, 'http://guest').pathname;
      const wss = { '/signaling': signaling, '/port-forward': portForward }[route];
      if (!wss) {
        socket.destroy();
        return;
      }
      wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
    });
    // The instance's side of a multiplexed port forward: frames of a 4-byte connection ID and its
    // bytes, answered here in upper case so the test sees each round trip.
    portForward.on('connection', (ws, req: import('http').IncomingMessage) => {
      forwards.push({ url: req.url!, ...(req.headers.authorization && { auth: req.headers.authorization }) });
      ws.on('message', (data: Buffer) => {
        if (data.length > 4)
          ws.send(
            Buffer.concat([data.subarray(0, 4), Buffer.from(data.subarray(4).toString().toUpperCase())]),
          );
      });
    });
    signaling.on('connection', (ws) => {
      ws.on('message', (data) => {
        const msg = JSON.parse(data.toString()) as Record<string, any>;
        signals.push(msg);
        reply(ws, msg);
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    apiUrl = `http://127.0.0.1:${(server.address() as import('net').AddressInfo).port}`;
  });

  afterAll(async () => {
    for (const client of [...signaling.clients, ...portForward.clients]) client.terminate();
    await new Promise<void>((resolve) => signaling.close(() => resolve()));
    await new Promise<void>((resolve) => portForward.close(() => resolve()));
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  // The fields of each signaling request, without the client-chosen id.
  const sent = () => signals.map(({ id, ...rest }) => rest);

  test('runs commands through POST /agent/exec and trusts CAs over HTTP', async () => {
    const limrun = new Limrun({ apiKey: 'key', baseURL: 'https://api.example.test' });
    const win = await limrun.windowsInstances.createClient({ apiUrl, token: 'control', logLevel: 'none' });
    requests.length = 0;
    signals.length = 0;
    try {
      expect(await win.exec('exit 3', { shell: 'cmd', timeoutSeconds: 60 })).toEqual({
        exitCode: 3,
        stdout: 'out\r\n',
        stderr: '',
      });
      await expect(win.exec('Get-Date')).rejects.toThrow(
        'POST /agent/exec failed: 502 agent: no_session: no user is logged on',
      );
      // A command the client could not wait for is refused before it is sent.
      await expect(win.exec('Get-Date', { timeoutSeconds: 7200 })).rejects.toThrow('timeoutSeconds');
      await win.addCaCertificate('-----BEGIN CERTIFICATE-----');

      expect(requests.map((r) => [r.method, r.path, r.auth, r.body])).toEqual([
        ['POST', '/agent/exec', 'Bearer control', { command: 'exit 3', shell: 'cmd', timeoutSeconds: 60 }],
        ['POST', '/agent/exec', 'Bearer control', { command: 'Get-Date' }],
        ['POST', '/trusted-cas', 'Bearer control', '-----BEGIN CERTIFICATE-----'],
      ]);
      expect(signals).toEqual([]);
    } finally {
      win.disconnect();
    }
  });

  test('restores a disk snapshot through POST /snapshot and follows its stream', async () => {
    const limrun = new Limrun({ apiKey: 'key', baseURL: 'https://api.example.test' });
    const win = await limrun.windowsInstances.createClient({ apiUrl, token: 'control', logLevel: 'none' });
    requests.length = 0;
    signals.length = 0;
    try {
      const encryptionKey = Buffer.alloc(32, 7).toString('base64');
      const progress: string[] = [];
      const restored = await win.restoreSnapshot({
        key: 'my-win',
        restoreKeys: ['my-win', 'base-'],
        encryptionKey,
        excludePaths: ['~\\**\\node_modules', 'C:\\work\\build'],
        onProgress: (p) => progress.push(`${p.phase} ${p.doneBytes ?? 0}`),
      });
      expect(restored).toEqual({
        phase: 'restored',
        key: 'my-win',
        matchKind: 'prefix_hit',
        totalBytes: 10,
        doneBytes: 10,
      });
      expect(progress).toEqual(['resolving 0', 'downloading 4', 'extracting 10', 'restored 10']);
      expect(requests.map((r) => [r.method, r.path, r.auth, r.body])).toEqual([
        [
          'POST',
          '/snapshot',
          'Bearer control',
          {
            key: 'my-win',
            restoreKeys: ['my-win', 'base-'],
            encryptionKey,
            excludePaths: ['~\\**\\node_modules', 'C:\\work\\build'],
          },
        ],
        ['GET', '/snapshot', 'Bearer control', undefined],
      ]);
      expect(signals).toEqual([]);
    } finally {
      win.disconnect();
    }
  });

  test('follows the restore of the keys the instance was created with when it names none', async () => {
    const limrun = new Limrun({ apiKey: 'key', baseURL: 'https://api.example.test' });
    const win = await limrun.windowsInstances.createClient({ apiUrl, token: 'control', logLevel: 'none' });
    requests.length = 0;
    try {
      const encryptionKey = Buffer.alloc(32, 7).toString('base64');
      const progress: string[] = [];
      const restored = await win.restoreSnapshot({
        encryptionKey,
        onProgress: (p) => progress.push(p.phase),
      });
      expect(restored).toEqual({
        phase: 'restored',
        key: 'my-win',
        matchKind: 'prefix_hit',
        totalBytes: 10,
        doneBytes: 10,
      });
      expect(progress).toEqual(['resolving', 'downloading', 'extracting', 'restored']);
      expect(requests.map((r) => [r.method, r.path, r.body])).toEqual([
        ['POST', '/snapshot', { encryptionKey }],
        ['GET', '/snapshot', undefined],
      ]);
    } finally {
      win.disconnect();
    }
  });

  test('resolves with the save when an instance from before create-time keys is given none', async () => {
    const limrun = new Limrun({ apiKey: 'key', baseURL: 'https://api.example.test' });
    const win = await limrun.windowsInstances.createClient({ apiUrl, token: 'control', logLevel: 'none' });
    restoresCreateKeys = false;
    requests.length = 0;
    try {
      expect(await win.restoreSnapshot({})).toEqual({ phase: 'idle' });
      expect(requests.map((r) => [r.method, r.path, r.body])).toEqual([['POST', '/snapshot', {}]]);
    } finally {
      restoresCreateKeys = true;
      win.disconnect();
    }
  });

  test('refuses a snapshot request on an image that keeps no snapshots', async () => {
    const limrun = new Limrun({ apiKey: 'key', baseURL: 'https://api.example.test' });
    const win = await limrun.windowsInstances.createClient({ apiUrl, token: 'control', logLevel: 'none' });
    keepsSnapshots = false;
    try {
      await expect(win.restoreSnapshot({ key: 'my-win' })).rejects.toBeInstanceOf(
        WindowsSnapshotUnavailableError,
      );
    } finally {
      keepsSnapshots = true;
      win.disconnect();
    }
  });

  test('drives the screen and apps with the macOS commands and field names', async () => {
    const limrun = new Limrun({ apiKey: 'key', baseURL: 'https://api.example.test' });
    const win = await limrun.windowsInstances.createClient({ apiUrl, token: 'control', logLevel: 'none' });
    requests.length = 0;
    signals.length = 0;
    try {
      await win.tap({ x: 10, y: 20 }, { button: 'right' });
      await win.typeText('hi');
      await win.pressKey('r', ['meta']);
      await win.pressKey('c', ['control', 'shift']);
      await win.scroll({ dy: 120, at: { x: 5, y: 6 } });
      await win.drag({ x: 1, y: 2 }, { x: 3, y: 4 }, { durationMs: 100 });
      await win.launchApp('notepad', { mode: 'RelaunchIfRunning', arguments: ['a.txt'], env: { A: 'b' } });
      await win.terminateApp('C:\\Windows\\notepad.exe');
      expect(
        await win.installApp('https://downloads.example/app.exe', {
          md5: 'abc',
          launchMode: 'ForegroundIfRunning',
        }),
      ).toEqual({ bundleId: 'C:\\App\\app.exe', url: 'https://downloads.example/app.exe' });
      // An installer that added no app resolves without an ID.
      expect(await win.installApp('https://downloads.example/driver.msi')).toEqual({
        url: 'https://downloads.example/driver.msi',
      });
      expect(await win.installAppByName('builds/hello')).toEqual({
        bundleId: 'C:\\App\\app.exe',
        assetName: 'builds/hello',
      });

      expect(sent()).toEqual([
        { type: 'tap', x: 10, y: 20, button: 'right' },
        { type: 'typeText', text: 'hi' },
        { type: 'pressKey', key: 'r', modifiers: ['meta'] },
        { type: 'pressKey', key: 'c', modifiers: ['control', 'shift'] },
        { type: 'scroll', dx: 0, dy: 120, coordinate: [5, 6] },
        { type: 'drag', fromX: 1, fromY: 2, toX: 3, toY: 4, durationMs: 100 },
        {
          type: 'launchApp',
          bundleId: 'notepad',
          mode: 'RelaunchIfRunning',
          args: ['a.txt'],
          env: { A: 'b' },
        },
        { type: 'terminateApp', bundleId: 'C:\\Windows\\notepad.exe' },
        {
          type: 'appInstallation',
          url: 'https://downloads.example/app.exe',
          md5: 'abc',
          launchMode: 'ForegroundIfRunning',
        },
        { type: 'appInstallation', url: 'https://downloads.example/driver.msi' },
        { type: 'appInstallation', assetName: 'builds/hello' },
      ]);
      expect(requests).toEqual([]);
    } finally {
      win.disconnect();
    }
    expect(win.getConnectionState()).toBe('disconnected');
  });

  test('records the screen with the macOS commands and downloads the MP4 from the instance', async () => {
    const limrun = new Limrun({ apiKey: 'key', baseURL: 'https://api.example.test' });
    const win = await limrun.windowsInstances.createClient({ apiUrl, token: 'control', logLevel: 'none' });
    requests.length = 0;
    signals.length = 0;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'windows-recording-'));
    try {
      expect(await win.startRecording({ quality: 8 })).toBe('rec-1');
      const localPath = path.join(dir, 'run.mp4');
      const url = await win.stopRecording(undefined, {
        localPath,
        presignedUrl: 'https://bucket.example/put',
      });
      expect(url).toBe(`${apiUrl}/files?name=recording_rec-1.mp4`);
      expect(fs.readFileSync(localPath, 'utf8')).toBe('mp4');
      await expect(win.stopRecording('Not Valid')).rejects.toThrow('recordingId must match');
      expect(await win.startRecording({ recordingId: 'kept', persist: { ttlSeconds: 600 } })).toBe('kept');

      expect(sent()).toEqual([
        { type: 'startVideoRecordingSession', quality: 8 },
        { type: 'stopVideoRecordingSession', upload: { presignedUrl: 'https://bucket.example/put' } },
        { type: 'startVideoRecordingSession', recordingId: 'kept', persist: true, ttlSeconds: 600 },
      ]);
      expect(requests.map((r) => [r.method, r.path, r.auth])).toEqual([
        ['GET', '/files?name=recording_rec-1.mp4', 'Bearer control'],
      ]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
      win.disconnect();
    }
  });

  test('reads and acts on UI Automation elements with the macOS commands and field names', async () => {
    const limrun = new Limrun({ apiKey: 'key', baseURL: 'https://api.example.test' });
    const win = await limrun.windowsInstances.createClient({ apiUrl, token: 'control', logLevel: 'none' });
    signals.length = 0;
    try {
      expect(await win.elementTree(undefined, { visibleOnly: true })).toEqual([notepad]);
      expect(await win.focusedElement()).toEqual({ element: editor });
      expect(
        await win.axSetWindowState({ ControlType: 'Window', NameContains: 'Notepad' }, 'maximized'),
      ).toEqual({
        element: editor,
      });
      expect(await win.axFindText('from')).toEqual([{ location: 6, length: 4 }]);
      expect(await win.axListMenuItems({ bundleId: 'C:\\Windows\\notepad.exe', path: ['Format'] })).toEqual([
        { title: 'Word Wrap', enabled: true, checked: true, children: [] },
      ]);
      await win.axShowMenu({ AutomationId: '15' });

      expect(sent()).toEqual([
        { type: 'elementTree', visibleOnly: true },
        { type: 'focusedElement' },
        {
          type: 'axPerform',
          action: 'setWindowState',
          selector: { ControlType: 'Window', NameContains: 'Notepad' },
          state: 'maximized',
        },
        { type: 'axPerform', action: 'findText', text: 'from' },
        {
          type: 'axPerform',
          action: 'listMenuItems',
          path: ['Format'],
          bundleId: 'C:\\Windows\\notepad.exe',
        },
        { type: 'axPerform', action: 'showMenu', selector: { AutomationId: '15' } },
      ]);
    } finally {
      win.disconnect();
    }
  });

  test('streams a run, enables SSH and forwards a local port into the guest', async () => {
    const limrun = new Limrun({ apiKey: 'key', baseURL: 'https://api.example.test' });
    const win = await limrun.windowsInstances.createClient({ apiUrl, token: 'control', logLevel: 'none' });
    requests.length = 0;
    signals.length = 0;
    forwards.length = 0;
    let tunnel: Awaited<ReturnType<typeof win.startPortForward>> | undefined;
    try {
      const lines: string[] = [];
      const proc = win.run('Get-Date', { cwd: 'C:\\work', env: ['A=b'], timeoutSeconds: 30 });
      proc.stdout.on('data', (line: string) => lines.push(line));
      expect((await proc).exitCode).toBe(0);
      expect(lines).toEqual(['Friday']);
      const run = requests.find((r) => r.path === '/exec')!;
      expect(run.auth).toBe('Bearer control');
      expect(run.body).toEqual({
        command: 'run',
        commandLine: 'Get-Date',
        cwd: 'C:\\work',
        env: ['A=b'],
        timeoutSeconds: 30,
      });

      expect(await win.enableSsh('ssh-ed25519 AAAA test')).toEqual({ user: 'limrun', port: 22 });
      expect(sent()).toEqual([{ type: 'enableSsh', publicKey: 'ssh-ed25519 AAAA test' }]);

      tunnel = await win.startPortForward(0, 22);
      const net = await import('net');
      const socket = net.connect({ host: '127.0.0.1', port: tunnel.address.port });
      const reply = await new Promise<string>((resolve, reject) => {
        socket.once('error', reject);
        socket.once('connect', () => socket.write('ssh-2.0'));
        socket.once('data', (data) => resolve(data.toString()));
      });
      socket.destroy();
      expect(reply).toBe('SSH-2.0');
      expect(forwards).toEqual([{ url: '/port-forward?port=22&mode=multiplexed', auth: 'Bearer control' }]);
    } finally {
      tunnel?.close();
      win.disconnect();
    }
  });
});

test("Windows recordings are listed from the instance's session artifacts", async () => {
  const urls: string[] = [];
  const client = new Limrun({
    apiKey: 'key',
    baseURL: 'https://api.example.test',
    fetch: async (input) => {
      urls.push(new URL(input.toString()).pathname + new URL(input.toString()).search);
      return Response.json([]);
    },
  });
  expect(await client.windowsInstances.listRecordings('windows_eu_01h')).toEqual([]);
  expect(urls).toEqual(['/v1/windows_instances/windows_eu_01h/session_artifacts?kind=recording']);
});
