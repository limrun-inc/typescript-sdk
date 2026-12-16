import Limrun, {
  Ios,
  MacosEgressHeadersError,
  MacosSnapshotEncryptionUnsupportedError,
  type MacosAxStandardAction,
} from '@limrun/api';
import { egressHeaderRetry, egressHeadersLabelValue } from '@limrun/api/internal/egress-headers';
import { nodeProxyTransport } from '@limrun/api/internal/proxy-transport';

const instance = {
  metadata: { id: 'macos_eu_01h', organizationId: 'org', createdAt: '2026-11-23T00:00:00Z' },
  spec: { region: 'eu-north1', inactivityTimeout: '3m' },
  status: {
    state: 'ready',
    endpointWebSocketUrl: 'wss://node.example/v1/macos_eu_01h/endpointWebSocket',
    streamToken: 'stream',
  },
};

test('macOS instances use their own routes, query params and conditional update', async () => {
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
      if (method === 'GET' && url.pathname === '/v1/macos_instances') {
        // One page: the request for the page after it gets nothing.
        return Response.json(url.searchParams.has('startingAfter') ? [] : [instance]);
      }
      return Response.json(instance);
    },
  });

  const created = await client.macosInstances.create({
    wait: true,
    metadata: { labels: { env: 'test' } },
    spec: { inactivityTimeout: '5m', jurisdiction: 'eu' },
  });
  expect(created.status.endpointWebSocketUrl).toBe(instance.status.endpointWebSocketUrl);

  const listed = [];
  for await (const item of client.macosInstances.list({ state: 'ready', labelSelector: 'env=test' })) {
    listed.push(item.metadata.id);
  }
  expect(listed).toEqual(['macos_eu_01h']);

  await client.macosInstances.get('macos_eu_01h');
  await client.macosInstances.update('macos_eu_01h', { ifMatch: '"v1"', metadata: { labels: {} } });
  await client.macosInstances.delete('macos_eu_01h');

  expect(calls.map((call) => `${call.method} ${call.url.pathname}`)).toEqual([
    'POST /v1/macos_instances',
    'GET /v1/macos_instances',
    'GET /v1/macos_instances',
    'GET /v1/macos_instances/macos_eu_01h',
    'PATCH /v1/macos_instances/macos_eu_01h',
    'DELETE /v1/macos_instances/macos_eu_01h',
  ]);
  expect(calls[0]!.url.searchParams.get('wait')).toBe('true');
  expect(calls[0]!.body).toEqual({
    metadata: { labels: { env: 'test' } },
    spec: { inactivityTimeout: '5m', jurisdiction: 'eu' },
  });
  expect(calls[1]!.url.searchParams.get('state')).toBe('ready');
  expect(calls[1]!.url.searchParams.get('labelSelector')).toBe('env=test');
  expect(calls[2]!.url.searchParams.get('startingAfter')).toBe('macos_eu_01h');
  expect(calls[4]!.headers.get('if-match')).toBe('"v1"');
  expect(calls[4]!.body).toEqual({ metadata: { labels: {} } });
});

describe('macOS client', () => {
  let server: import('http').Server;
  let signaling: import('ws').WebSocketServer;
  let apiUrl: string;
  const requests: Array<{ method: string; path: string; auth?: string; body: unknown }> = [];
  const signals: Array<Record<string, unknown>> = [];
  // Whether the instance serves POST /snapshot and its status stream, as limacvm does since they
  // were added; an older one answers 404 and restores over signaling only.
  let servesSnapshotRequests = false;
  const signalingUrls: string[] = [];

  // Nodes in the shape limacvm reads them from a guest.
  const saveButton = {
    type: 'Button',
    role: 'AXButton',
    role_description: 'button',
    AXLabel: 'Save',
    title: 'Save',
    AXUniqueId: 'saveButton',
    enabled: true,
    pid: 372,
    actions: ['press', 'showMenu', 'Archive'],
    frame: { x: 449, y: 227, width: 81, height: 20 },
    AXFrame: '{{449, 227}, {81, 20}}',
    children: [],
  };
  const finder = {
    type: 'Application',
    role: 'AXApplication',
    role_description: 'application',
    AXLabel: 'Finder',
    title: 'Finder',
    enabled: false,
    pid: 372,
    actions: [],
    frame: { x: 0, y: 1116, width: 0, height: 0 },
    AXFrame: '{{0.0, 1116.0}, {0.0, 0.0}}',
    children: [saveButton],
    has_offscreen_children: true,
  };

  const fileMenu = [
    {
      title: 'File',
      enabled: true,
      children: [
        { title: 'Export as PDF…', enabled: true, shortcut: '⌘⇧E', children: [] },
        { title: 'Show Ruler', enabled: true, checked: true, children: [] },
      ],
    },
  ];

  // Replies to one axPerform action with the fields the instance sets for it.
  const axPerformReply = (msg: Record<string, any>): Record<string, unknown> => {
    switch (msg['action']) {
      case 'findText':
        return { ranges: [{ location: 4, length: 5, frame: { x: 10, y: 20, width: 30, height: 12 } }] };
      case 'selectMenuItem':
        return msg['path'][0] === 'Nope' ?
            { error: 'no menu item "Nope"; titles: Apple, Finder, File', code: 'element_not_found' }
          : { path: ['File', 'Export as PDF…'], shortcut: '⌘⇧E' };
      case 'listMenuItems':
        return { menu: fileMenu };
      case 'waitForElement':
        if (msg['timeoutMs'] === 0) return { error: 'timed out waiting', code: 'timeout' };
        return { element: msg['gone'] ? null : { ...saveButton, children: undefined } };
      default:
        return { element: { ...saveButton, children: undefined } };
    }
  };

  // Replies to a signaling request, as limacvm does; streams send several messages.
  const reply = (ws: import('ws').WebSocket, msg: Record<string, any>) => {
    const send = (m: Record<string, unknown>) => ws.send(JSON.stringify(m));
    const id = msg['id'];
    switch (msg['type']) {
      case 'screenshot':
        return send({
          type: 'screenshotResult',
          id,
          base64: Buffer.from([0xff, 0xd8, 0xff]).toString('base64'),
          width: 3,
          height: 1,
        });
      case 'enableSsh':
        return send({ type: 'enableSshResult', id, user: 'limrun', port: 22 });
      case 'restoreSnapshot':
        send({ type: 'restoreSnapshotProgress', id, progress: { phase: 'resolving' } });
        send({
          type: 'restoreSnapshotProgress',
          id,
          progress: { phase: 'downloading', totalBytes: 10, doneBytes: 4 },
        });
        return send({
          type: 'restoreSnapshotResult',
          id,
          progress: { phase: 'restored', key: 'my-mac', matchKind: 'exact_hit' },
        });
      case 'startVideoRecordingSession':
        return send({
          type: 'startVideoRecordingSessionResult',
          id,
          recordingId: 'rec-1',
          captureId: 'rec-123',
        });
      case 'stopVideoRecordingSession':
        return send({ type: 'stopVideoRecordingSessionResult', id, recordingId: 'rec-1' });
      case 'startSpeakerRecording':
        return send({ type: 'startSpeakerRecordingResult', id, recordingId: 'spk-1' });
      case 'stopSpeakerRecording':
        return send({ type: 'stopSpeakerRecordingResult', id, recordingId: 'spk-1' });
      case 'listApps':
        return send({
          type: 'listAppsResult',
          id,
          apps: JSON.stringify([
            { bundleId: 'com.apple.TextEdit', name: 'TextEdit', installType: 'system', pid: 7 },
            { bundleId: 'com.example.app', name: 'Example', installType: 'user', installedAt: 1 },
          ]),
        });
      case 'launchApp':
        return send({ type: 'launchAppResult', id, bundleId: 'com.example.app', pid: 42, launched: true });
      case 'appInstallation':
        return msg['url'] === 'https://storage.example/ios.tar.gz' ?
            send({
              type: 'appInstallationResult',
              id,
              url: msg['url'],
              error: 'the asset holds no macOS app',
            })
          : send({
              type: 'appInstallationResult',
              id,
              ...(msg['url'] && { url: msg['url'] }),
              ...(msg['assetName'] && { assetName: msg['assetName'] }),
              bundleId: 'com.example.hello',
            });
      case 'terminateApp':
        return send({
          type: 'terminateAppResult',
          id,
          ...(msg['bundleId'] === 'com.missing' && { error: 'no app com.missing is installed' }),
        });
      case 'acceptAuthDialog':
        return send({
          type: 'acceptAuthDialogResult',
          id,
          app: 'SecurityAgent',
          message: 'Allow administrator access for a script started by bash?',
        });
      case 'setPermissions': {
        const changes = msg['permissions'] as { permission: string; app: string; allowed?: boolean }[];
        if (changes.some((c) => c.app === 'com.missing')) {
          return send({ type: 'setPermissionsResult', id, error: 'no app com.missing is installed' });
        }
        return send({
          type: 'setPermissionsResult',
          id,
          permissions: changes.map((c) => ({
            permission: c.permission,
            app: c.app,
            client: c.app === 'Terminal' ? 'com.apple.Terminal' : c.app,
            allowed: c.allowed ?? true,
          })),
        });
      }
      case 'appLogTail':
        return send({ type: 'appLogTailResult', id, bundleId: msg['bundleId'], logs: 'one\ntwo' });
      case 'elementTree':
        return send({
          type: 'elementTreeResult',
          id,
          json: JSON.stringify(msg['point'] ? [saveButton] : [finder]),
          ...(msg['waitForIdleTimeoutMs'] !== undefined && { idle: false }),
        });
      case 'focusedElement':
        return send({ type: 'focusedElementResult', id, json: null });
      case 'tapElement':
        return msg['selector']['AXLabel'] === 'Missing' ?
            send({
              type: 'tapElementResult',
              id,
              error: 'no element matches the selector',
              code: 'element_not_found',
            })
          : send({
              type: 'tapElementResult',
              id,
              elementLabel: 'Save',
              elementType: 'Button',
              method: msg['activate'] ?? 'click',
            });
      case 'incrementElement':
      case 'decrementElement':
      case 'setElementValue':
        return send({ type: `${msg['type']}Result`, id, elementLabel: 'Volume' });
      case 'axPerform': {
        const { id: _, type: __, ...result } = axPerformReply(msg);
        return send({ type: 'axPerformResult', id, ...result });
      }
      default:
        return send({ type: `${msg['type']}Result`, id });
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
        if (servesSnapshotRequests && req.url === '/snapshot') {
          const save = { phase: 'idle' };
          if (req.method === 'POST') {
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ restore: { phase: 'resolving' }, save }));
          } else {
            const events = [
              { restore: { phase: 'downloading', key: 'my-mac', doneBytes: 2 }, save },
              { restore: { phase: 'downloading', key: 'my-mac', bytes: 10, doneBytes: 4 }, save },
              {
                restore: {
                  phase: 'restored',
                  key: 'my-mac',
                  matchKind: 'exact_hit',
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
          }
        } else if (req.url === '/exec') {
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ execId: 'run-1' }));
        } else if (req.url!.startsWith('/exec/run-1/events')) {
          res.setHeader('Content-Type', 'text/event-stream');
          res.end(
            'id: 0\nevent: command\ndata: sw_vers\n\n' +
              'id: 1\nevent: stdout\ndata: 27.2.1\n\n' +
              'id: 2\nevent: exitCode\ndata: 0\n\n',
          );
        } else if (req.url === '/app-logs/stream?bundleId=com.apple.TextEdit') {
          res.setHeader('Content-Type', 'text/event-stream');
          res.end('data: a\n\n: keepalive\n\ndata: b1\ndata: b2\n\n');
        } else if (req.url === '/app-logs/stream?bundleId=com.missing') {
          res.statusCode = 404;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ message: 'no app com.missing is installed' }));
        } else if (req.url!.startsWith('/files?')) {
          res.setHeader('Content-Type', 'video/mp4');
          res.end(Buffer.from('mp4'));
        } else if (req.url === '/egress-headers' && req.method === 'PUT') {
          // As limacvm answers: the set it applied, or a refusal in Vapor's error shape.
          const set = body as Record<string, any>;
          res.setHeader('Content-Type', 'application/json');
          if (set['headers']?.['Authorization'] !== undefined) {
            res.statusCode = 400;
            res.end(JSON.stringify({ error: true, reason: 'Authorization is both a value and a secret' }));
          } else {
            res.end(
              JSON.stringify({
                domains: set['domains'],
                headers: set['headers'] ?? {},
                headersFromSecret: set['headersFromSecret'] ?? {},
              }),
            );
          }
        } else if (req.url === '/trusted-cas') {
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ sha256: 'ab'.repeat(32) }));
        } else {
          res.statusCode = 404;
          res.end();
        }
      });
    });
    signaling = new WebSocketServer({ server, path: '/signaling' });
    signaling.on('connection', (ws, req) => {
      signalingUrls.push(req.url!);
      ws.on('message', (data) => {
        const msg = JSON.parse(data.toString()) as Record<string, any>;
        signals.push(msg);
        reply(ws, msg);
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address() as import('net').AddressInfo;
    apiUrl = `http://127.0.0.1:${address.port}`;
  });

  afterAll(async () => {
    for (const client of signaling.clients) client.terminate();
    await new Promise<void>((resolve) => signaling.close(() => resolve()));
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  // The fields of each signaling request, without the client-chosen id.
  const sent = () => signals.map(({ id, ...rest }) => (expect(typeof id).toBe('string'), rest));

  test('runs commands over HTTP, and sets up SSH and drives the screen over signaling', async () => {
    const limrun = new Limrun({ apiKey: 'key', baseURL: 'https://api.example.test' });
    const mac = await limrun.macosInstances.createClient({ apiUrl, token: 'control', logLevel: 'none' });
    signals.length = 0;
    try {
      expect(signalingUrls.at(-1)).toBe('/signaling?token=control');
      expect(mac.getConnectionState()).toBe('connected');

      const lines: string[] = [];
      const proc = mac.run('sw_vers', { cwd: 'Desktop', env: ['A=b'], timeoutSeconds: 30 });
      proc.stdout.on('data', (line: string) => lines.push(line));
      const result = await proc;
      expect(result.exitCode).toBe(0);
      expect(lines).toEqual(['27.2.1']);

      expect(await mac.enableSsh('ssh-ed25519 AAAA test')).toEqual({ user: 'limrun', port: 22 });
      expect([...(await mac.screenshot())]).toEqual([0xff, 0xd8, 0xff]);
      await mac.tap({ x: 10, y: 20 }, { button: 'right' });
      await mac.typeText('hi');
      await mac.pressKey('q', ['command']);
      await mac.scroll({ dy: 300, at: { x: 5, y: 6 } });
      await mac.drag({ x: 1, y: 2 }, { x: 3, y: 4 }, { durationMs: 100 });
      const progress: string[] = [];
      const restored = await mac.restoreSnapshot({
        key: 'my-mac',
        restoreKeys: ['my-mac', 'base-'],
        excludePaths: ['~/**/node_modules'],
        onProgress: (p) => progress.push(p.phase),
      });
      expect(restored).toEqual({ phase: 'restored', key: 'my-mac', matchKind: 'exact_hit' });
      expect(progress).toEqual(['resolving', 'downloading', 'restored']);

      // This instance predates POST /snapshot, so the restore falls back to signaling.
      expect(requests.filter((r) => r.method === 'POST').map((r) => [r.path, r.auth])).toEqual([
        ['/exec', 'Bearer control'],
        ['/snapshot', 'Bearer control'],
      ]);
      expect(sent()).toEqual([
        { type: 'enableSsh', publicKey: 'ssh-ed25519 AAAA test' },
        { type: 'screenshot' },
        { type: 'tap', x: 10, y: 20, button: 'right' },
        { type: 'typeText', text: 'hi' },
        { type: 'pressKey', key: 'q', modifiers: ['command'] },
        { type: 'scroll', dx: 0, dy: 300, coordinate: [5, 6] },
        { type: 'drag', fromX: 1, fromY: 2, toX: 3, toY: 4, durationMs: 100 },
        {
          type: 'restoreSnapshot',
          key: 'my-mac',
          restoreKeys: ['my-mac', 'base-'],
          excludePaths: ['~/**/node_modules'],
        },
      ]);

      // This instance would ignore an encryption key, so the restore sends nothing at all.
      await expect(
        mac.restoreSnapshot({ key: 'my-mac', encryptionKey: Buffer.alloc(32, 7).toString('base64') }),
      ).rejects.toBeInstanceOf(MacosSnapshotEncryptionUnsupportedError);
      expect(sent()).toHaveLength(8);
    } finally {
      mac.disconnect();
    }
    expect(mac.getConnectionState()).toBe('disconnected');
  });

  test('restores through POST /snapshot and its stream when the instance serves them', async () => {
    const limrun = new Limrun({ apiKey: 'key', baseURL: 'https://api.example.test' });
    const mac = await limrun.macosInstances.createClient({ apiUrl, token: 'control', logLevel: 'none' });
    servesSnapshotRequests = true;
    requests.length = 0;
    signals.length = 0;
    try {
      const encryptionKey = Buffer.alloc(32, 7).toString('base64');
      const progress: string[] = [];
      const restored = await mac.restoreSnapshot({
        key: 'my-mac',
        encryptionKey,
        excludePaths: ['~/**/node_modules'],
        onProgress: (p) => progress.push(`${p.phase} ${p.doneBytes ?? 0}`),
      });
      expect(restored).toEqual({
        phase: 'restored',
        key: 'my-mac',
        matchKind: 'exact_hit',
        totalBytes: 10,
        doneBytes: 10,
      });
      // A download that has not learned its total yet still reports its progress.
      expect(progress).toEqual(['resolving 0', 'downloading 2', 'downloading 4', 'restored 10']);
      expect(requests.map((r) => [r.method, r.path, r.auth, r.body])).toEqual([
        [
          'POST',
          '/snapshot',
          'Bearer control',
          { key: 'my-mac', encryptionKey, excludePaths: ['~/**/node_modules'] },
        ],
        ['GET', '/snapshot', 'Bearer control', undefined],
      ]);
      expect(signals).toEqual([]);
    } finally {
      servesSnapshotRequests = false;
      mac.disconnect();
    }
  });

  test('records the screen, runs apps, captures logs, events and performance, and trusts CAs', async () => {
    const fs = await import('fs');
    const os = await import('os');
    const pathModule = await import('path');
    const limrun = new Limrun({ apiKey: 'key', baseURL: 'https://api.example.test' });
    const mac = await limrun.macosInstances.createClient({ apiUrl, token: 'control', logLevel: 'none' });
    requests.length = 0;
    signals.length = 0;
    try {
      expect(await mac.startRecording({ quality: 7, persist: { ttlSeconds: 600 } })).toBe('rec-1');
      const localPath = pathModule.join(fs.mkdtempSync(pathModule.join(os.tmpdir(), 'mac-rec-')), 'out.mp4');
      const url = await mac.stopRecording(undefined, { localPath });
      expect(url).toBe(`${apiUrl}/files?name=recording_rec-1.mp4`);
      expect(fs.readFileSync(localPath, 'utf8')).toBe('mp4');
      await mac.stopRecording('rec-1', { presignedUrl: 'https://bucket.example/put' });
      await expect(mac.stopRecording('Not Valid')).rejects.toThrow('recordingId must match');
      await mac.startRecording({ audio: false });
      expect(await mac.startSpeakerRecording()).toBe('spk-1');
      const speakerPath = pathModule.join(pathModule.dirname(localPath), 'speaker.wav');
      expect(await mac.stopSpeakerRecording(undefined, { localPath: speakerPath })).toBe(
        `${apiUrl}/files?name=speaker_spk-1.wav`,
      );
      expect(fs.existsSync(speakerPath)).toBe(true);

      expect(await mac.listApps()).toEqual([
        { bundleId: 'com.apple.TextEdit', name: 'TextEdit', installType: 'system', pid: 7 },
        { bundleId: 'com.example.app', name: 'Example', installType: 'user', installedAt: 1 },
      ]);
      expect(
        await mac.launchApp('Example', { mode: 'RelaunchIfRunning', arguments: ['-v'], env: { A: 'b' } }),
      ).toEqual({ bundleId: 'com.example.app', pid: 42, launched: true });
      await mac.terminateApp('com.example.app');
      await expect(mac.terminateApp('com.missing')).rejects.toThrow('no app com.missing is installed');
      expect(await mac.appLogTail('com.apple.TextEdit', 50)).toBe('one\ntwo');
      await mac.startAppLogCapture({ bundleId: 'com.apple.TextEdit', persist: true });
      await mac.stopAppLogCapture();
      await mac.startEventCapture();
      await mac.stopEventCapture();
      await mac.startPerformanceCapture({ ttlSeconds: 3600 });
      await mac.stopPerformanceCapture();
      expect(await mac.addCaCertificate('-----BEGIN CERTIFICATE-----')).toEqual({ sha256: 'ab'.repeat(32) });
      expect(await mac.acceptAuthDialog()).toEqual({
        app: 'SecurityAgent',
        message: 'Allow administrator access for a script started by bash?',
      });
      expect(
        await mac.setPermissions([
          { permission: 'accessibility', app: 'Terminal' },
          { permission: 'screenRecording', app: 'com.example.app', allowed: false },
        ]),
      ).toEqual([
        { permission: 'accessibility', app: 'Terminal', client: 'com.apple.Terminal', allowed: true },
        { permission: 'screenRecording', app: 'com.example.app', client: 'com.example.app', allowed: false },
      ]);
      await expect(
        mac.setPermissions([{ permission: 'fullDiskAccess', app: 'com.missing' }]),
      ).rejects.toThrow('no app com.missing is installed');

      expect(requests.map((r) => [r.method, r.path, r.auth])).toEqual([
        ['GET', '/files?name=recording_rec-1.mp4', 'Bearer control'],
        ['GET', '/files?name=speaker_spk-1.wav', 'Bearer control'],
        ['POST', '/trusted-cas', 'Bearer control'],
      ]);
      expect(sent()).toEqual([
        { type: 'startVideoRecordingSession', quality: 7, persist: true, ttlSeconds: 600 },
        { type: 'stopVideoRecordingSession' },
        {
          type: 'stopVideoRecordingSession',
          recordingId: 'rec-1',
          upload: { presignedUrl: 'https://bucket.example/put' },
        },
        { type: 'startVideoRecordingSession', audio: false },
        { type: 'startSpeakerRecording' },
        { type: 'stopSpeakerRecording' },
        { type: 'listApps' },
        {
          type: 'launchApp',
          bundleId: 'Example',
          mode: 'RelaunchIfRunning',
          args: ['-v'],
          env: { A: 'b' },
        },
        { type: 'terminateApp', bundleId: 'com.example.app' },
        { type: 'terminateApp', bundleId: 'com.missing' },
        { type: 'appLogTail', bundleId: 'com.apple.TextEdit', lines: 50 },
        { type: 'startAppLogCapture', bundleId: 'com.apple.TextEdit', persist: true },
        { type: 'stopAppLogCapture' },
        { type: 'startEventCapture' },
        { type: 'stopEventCapture' },
        { type: 'startPerformanceCapture', ttlSeconds: 3600 },
        { type: 'stopPerformanceCapture' },
        { type: 'acceptAuthDialog' },
        {
          type: 'setPermissions',
          permissions: [
            { permission: 'accessibility', app: 'Terminal' },
            { permission: 'screenRecording', app: 'com.example.app', allowed: false },
          ],
        },
        { type: 'setPermissions', permissions: [{ permission: 'fullDiskAccess', app: 'com.missing' }] },
      ]);
    } finally {
      mac.disconnect();
    }
  });

  test('reads the element tree and acts on elements by selector, as on iOS', async () => {
    const limrun = new Limrun({ apiKey: 'key', baseURL: 'https://api.example.test' });
    const mac = await limrun.macosInstances.createClient({ apiUrl, token: 'control', logLevel: 'none' });
    signals.length = 0;
    try {
      expect(await mac.elementTree()).toEqual([finder]);
      expect(await mac.elementTree({ x: 490, y: 237 })).toEqual([saveButton]);
      expect(JSON.parse(await mac.elementTreeRaw(undefined, { visibleOnly: true }))).toEqual([finder]);
      expect(await mac.readElementTree()).toEqual({ tree: [finder] });
      expect(await mac.readElementTree(undefined, { waitForIdleTimeoutMs: 500 })).toEqual({
        tree: [finder],
        idle: false,
      });
      expect(await mac.focusedElement()).toEqual({ element: null });
      expect(await mac.tapElement({ AXUniqueId: 'saveButton' })).toEqual({
        elementLabel: 'Save',
        elementType: 'Button',
        method: 'click',
      });
      expect(await mac.tapElement({ type: 'button', AXLabel: 'Save' }, { activate: 'ax' })).toEqual({
        elementLabel: 'Save',
        elementType: 'Button',
        method: 'ax',
      });
      // A failure carries the instance's code, as an iOS one does.
      const missing = await mac.tapElement({ AXLabel: 'Missing' }).catch((error) => error);
      expect(missing).toBeInstanceOf(Ios.CommandError);
      expect(missing).toMatchObject({
        message: 'no element matches the selector',
        code: 'element_not_found',
      });
      expect(await mac.incrementElement({ AXLabel: 'Volume' })).toEqual({ elementLabel: 'Volume' });
      expect(await mac.decrementElement({ AXLabel: 'Volume' })).toEqual({ elementLabel: 'Volume' });
      expect(await mac.setElementValue('hello', { AXUniqueId: 'name' })).toEqual({ elementLabel: 'Volume' });
      await mac.setElementValue('hello');

      expect(sent()).toEqual([
        { type: 'elementTree' },
        { type: 'elementTree', point: { x: 490, y: 237 } },
        { type: 'elementTree', visibleOnly: true },
        { type: 'elementTree' },
        { type: 'elementTree', waitForIdleTimeoutMs: 500 },
        { type: 'focusedElement' },
        { type: 'tapElement', selector: { AXUniqueId: 'saveButton' } },
        { type: 'tapElement', selector: { type: 'button', AXLabel: 'Save' }, activate: 'ax' },
        { type: 'tapElement', selector: { AXLabel: 'Missing' } },
        { type: 'incrementElement', selector: { AXLabel: 'Volume' } },
        { type: 'decrementElement', selector: { AXLabel: 'Volume' } },
        { type: 'setElementValue', text: 'hello', selector: { AXUniqueId: 'name' } },
        { type: 'setElementValue', text: 'hello' },
      ]);
    } finally {
      mac.disconnect();
    }
  });

  test('performs Accessibility actions, attribute changes, text search, menus and waits over axPerform', async () => {
    const limrun = new Limrun({ apiKey: 'key', baseURL: 'https://api.example.test' });
    const mac = await limrun.macosInstances.createClient({ apiUrl, token: 'control', logLevel: 'none' });
    signals.length = 0;
    const save = { AXUniqueId: 'saveButton' };
    const window = { type: 'Window' };
    const acted = { element: { ...saveButton, children: undefined } };
    try {
      expect(await mac.axShowMenu(save)).toEqual(acted);
      expect(await mac.axAction(save, 'press')).toEqual(acted);
      await mac.axScrollToVisible(save);
      expect(await mac.axCustom(save, 'Archive')).toEqual(acted);
      expect(await mac.axFocus(save)).toEqual(acted);
      await mac.axSelect(save);
      await mac.axSelect(save, false);
      await mac.axExpand(save);
      await mac.axCollapse(save);
      await mac.axSelectText({ location: 2, length: 3 });
      await mac.axSelectText({ location: 0, length: 0 }, save);
      await mac.axReplaceText('hi');
      await mac.axReplaceText('hi', save);
      await mac.axSetFrame(window, { x: 0, y: 25, width: 800, height: 600 });
      await mac.axSetWindowState(window, 'fullScreen');
      expect(await mac.axFindText('hello')).toEqual([
        { location: 4, length: 5, frame: { x: 10, y: 20, width: 30, height: 12 } },
      ]);
      await mac.axFindText('Hello', { selector: save, ignoreCase: true });
      expect(await mac.axSelectMenuItem(['file', 'Export as PDF...'])).toEqual({
        path: ['File', 'Export as PDF…'],
        shortcut: '⌘⇧E',
      });
      const missing = await mac
        .axSelectMenuItem(['Nope'], { bundleId: 'com.apple.finder' })
        .catch((error) => error);
      expect(missing).toBeInstanceOf(Ios.CommandError);
      expect(missing).toMatchObject({ code: 'element_not_found' });
      expect(await mac.axListMenuItems()).toEqual(fileMenu);
      await mac.axListMenuItems({ path: ['File'], bundleId: 'com.apple.TextEdit' });
      expect(await mac.axWaitForElement(save, { timeoutMs: 5000 })).toEqual(acted.element);
      expect(await mac.axWaitForElement(save, { gone: true })).toBeNull();
      await expect(mac.axWaitForElement(save, { timeoutMs: 0 })).rejects.toMatchObject({ code: 'timeout' });

      const ax = (action: string, params: Record<string, unknown> = {}) => ({
        type: 'axPerform',
        action,
        ...params,
      });
      expect(sent()).toEqual([
        ax('showMenu', { selector: save }),
        ax('press', { selector: save }),
        ax('scrollToVisible', { selector: save }),
        ax('custom', { selector: save, name: 'Archive' }),
        ax('focus', { selector: save }),
        ax('select', { selector: save }),
        ax('select', { selector: save, selected: false }),
        ax('expand', { selector: save }),
        ax('collapse', { selector: save }),
        ax('selectText', { location: 2, length: 3 }),
        ax('selectText', { selector: save, location: 0, length: 0 }),
        ax('replaceText', { text: 'hi' }),
        ax('replaceText', { selector: save, text: 'hi' }),
        ax('setFrame', { selector: window, frame: { x: 0, y: 25, width: 800, height: 600 } }),
        ax('setWindowState', { selector: window, state: 'fullScreen' }),
        ax('findText', { text: 'hello' }),
        ax('findText', { selector: save, text: 'Hello', ignoreCase: true }),
        ax('selectMenuItem', { path: ['file', 'Export as PDF...'] }),
        ax('selectMenuItem', { path: ['Nope'], bundleId: 'com.apple.finder' }),
        ax('listMenuItems'),
        ax('listMenuItems', { path: ['File'], bundleId: 'com.apple.TextEdit' }),
        ax('waitForElement', { selector: save, timeoutMs: 5000 }),
        ax('waitForElement', { selector: save, gone: true, timeoutMs: 10000 }),
        ax('waitForElement', { selector: save, timeoutMs: 0 }),
      ]);
    } finally {
      mac.disconnect();
    }
  });

  test('each standard Accessibility action has its own method named after it', async () => {
    const limrun = new Limrun({ apiKey: 'key', baseURL: 'https://api.example.test' });
    const mac = await limrun.macosInstances.createClient({ apiUrl, token: 'control', logLevel: 'none' });
    signals.length = 0;
    const actions = [
      'press',
      'increment',
      'decrement',
      'confirm',
      'cancel',
      'raise',
      'showMenu',
      'pick',
      'scrollToVisible',
      'showAlternateUI',
      'showDefaultUI',
    ] as const satisfies readonly MacosAxStandardAction[];
    try {
      for (const action of actions) {
        const method = `ax${action[0]!.toUpperCase()}${action.slice(1)}` as `ax${Capitalize<typeof action>}`;
        await mac[method]({ AXLabel: 'Volume' });
      }
      expect(sent()).toEqual(
        actions.map((action) => ({ type: 'axPerform', action, selector: { AXLabel: 'Volume' } })),
      );
    } finally {
      mac.disconnect();
    }
  });

  test("installs Mac apps from a URL or an asset name with limulator's appInstallation", async () => {
    const limrun = new Limrun({ apiKey: 'key', baseURL: 'https://api.example.test' });
    const mac = await limrun.macosInstances.createClient({ apiUrl, token: 'control', logLevel: 'none' });
    signals.length = 0;
    try {
      expect(
        await mac.installApp('https://storage.example/hello.tar.gz', {
          md5: 'abc',
          launchMode: 'RelaunchIfRunning',
        }),
      ).toEqual({ bundleId: 'com.example.hello', url: 'https://storage.example/hello.tar.gz' });
      expect(await mac.installAppByName('preview/pr-1-macos')).toEqual({
        bundleId: 'com.example.hello',
        assetName: 'preview/pr-1-macos',
      });
      await expect(mac.installApp('https://storage.example/ios.tar.gz')).rejects.toThrow(
        'the asset holds no macOS app',
      );
      expect(() => mac.installApp('')).toThrow('url must not be empty');
      expect(sent()).toEqual([
        {
          type: 'appInstallation',
          url: 'https://storage.example/hello.tar.gz',
          md5: 'abc',
          launchMode: 'RelaunchIfRunning',
        },
        { type: 'appInstallation', assetName: 'preview/pr-1-macos' },
        { type: 'appInstallation', url: 'https://storage.example/ios.tar.gz' },
      ]);
    } finally {
      mac.disconnect();
    }
  });

  test('replaces the egress headers with PUT /egress-headers and returns the applied set', async () => {
    const limrun = new Limrun({ apiKey: 'key', baseURL: 'https://api.example.test' });
    const mac = await limrun.macosInstances.createClient({ apiUrl, token: 'control', logLevel: 'none' });
    requests.length = 0;
    try {
      const set = {
        domains: ['api.example.com'],
        values: { 'X-Run-Id': 'run-4812' },
        fromSecret: { Authorization: 'name/api-key' },
      };
      expect(await mac.setEgressHeaders(set)).toEqual(set);
      expect(await mac.setEgressHeaders({ domains: ['api.example.com'] })).toEqual({
        domains: ['api.example.com'],
        values: {},
        fromSecret: {},
      });
      const refused = mac.setEgressHeaders({ domains: ['api.example.com'], values: { Authorization: 'x' } });
      await expect(refused).rejects.toThrow(
        'Setting the egress headers failed: 400 Authorization is both a value and a secret',
      );
      await expect(refused).rejects.toMatchObject({ status: 400 });
      expect(requests).toEqual([
        {
          method: 'PUT',
          path: '/egress-headers',
          auth: 'Bearer control',
          // The instance's body names the values headers and the references headersFromSecret.
          body: {
            domains: ['api.example.com'],
            headers: { 'X-Run-Id': 'run-4812' },
            headersFromSecret: { Authorization: 'name/api-key' },
          },
        },
        {
          method: 'PUT',
          path: '/egress-headers',
          auth: 'Bearer control',
          body: { domains: ['api.example.com'] },
        },
        {
          method: 'PUT',
          path: '/egress-headers',
          auth: 'Bearer control',
          body: { domains: ['api.example.com'], headers: { Authorization: 'x' } },
        },
      ]);
    } finally {
      mac.disconnect();
    }
  });

  test('streams an app log as server-sent events, one line per event', async () => {
    const limrun = new Limrun({ apiKey: 'key', baseURL: 'https://api.example.test' });
    const mac = await limrun.macosInstances.createClient({ apiUrl, token: 'control', logLevel: 'none' });
    signals.length = 0;
    requests.length = 0;
    try {
      const lines: string[] = [];
      const ended = await new Promise<Error>((resolve) => {
        mac.streamAppLog('com.apple.TextEdit', { onEntry: (line) => lines.push(line), onError: resolve });
      });
      expect(lines).toEqual(['a', 'b1\nb2']);
      expect(ended.message).toBe('the app log stream ended');
      const refused = await new Promise<Error>((resolve) => {
        mac.streamAppLog('com.missing', { onEntry: () => {}, onError: resolve });
      });
      expect(refused.message).toBe('GET /app-logs/stream failed: 404 no app com.missing is installed');
      expect(requests.map((r) => [r.method, r.path, r.auth])).toEqual([
        ['GET', '/app-logs/stream?bundleId=com.apple.TextEdit', 'Bearer control'],
        ['GET', '/app-logs/stream?bundleId=com.missing', 'Bearer control'],
      ]);
      expect(signals).toEqual([]);
    } finally {
      mac.disconnect();
    }
  });
});

test('macOS session artifacts are listed by kind', async () => {
  const urls: string[] = [];
  const client = new Limrun({
    apiKey: 'key',
    baseURL: 'https://api.example.test',
    fetch: async (input) => {
      urls.push(new URL(input.toString()).pathname + new URL(input.toString()).search);
      return Response.json([]);
    },
  });
  await client.macosInstances.listRecordings('macos_eu_01h');
  await client.macosInstances.listAppLogs('macos_eu_01h');
  await client.macosInstances.listEvents('macos_eu_01h');
  await client.macosInstances.listPerformanceCaptures('macos_eu_01h');
  await client.macosInstances.listSessionArtifacts('macos_eu_01h');
  expect(urls).toEqual([
    '/v1/macos_instances/macos_eu_01h/session_artifacts?kind=recording',
    '/v1/macos_instances/macos_eu_01h/session_artifacts?kind=appLog',
    '/v1/macos_instances/macos_eu_01h/session_artifacts?kind=eventLog',
    '/v1/macos_instances/macos_eu_01h/session_artifacts?kind=performance',
    '/v1/macos_instances/macos_eu_01h/session_artifacts',
  ]);
});

test('a macOS tunnel dials the instance with its token and inspects as iOS and Android do', async () => {
  const { WebSocketServer } = await import('ws');
  const { destinationTunnelConfigHash, normalizeDestinationTunnelInspection } = await import(
    '../src/destination-tunnel'
  );
  const relay = new WebSocketServer({ host: '127.0.0.1', port: 0 });
  await new Promise<void>((resolve) => relay.once('listening', () => resolve()));
  const port = (relay.address() as import('net').AddressInfo).port;
  const seen: Array<{ path: string; auth?: string; start: Record<string, unknown> }> = [];
  relay.on('connection', (ws, req) => {
    ws.once('message', (data) => {
      const start = JSON.parse(data.toString()) as Record<string, unknown>;
      seen.push({
        path: req.url!,
        ...(req.headers.authorization && { auth: req.headers.authorization }),
        start,
      });
      if (start['type'] !== 'start') return;
      ws.send(
        JSON.stringify({
          type: 'ready',
          version: 1,
          tunnelId: 'tun-1',
          configHash: destinationTunnelConfigHash(
            ['localhost:3000'],
            normalizeDestinationTunnelInspection({ enabled: true, captureBodies: false }),
          ),
          selectors: [{ id: 'selector-1', kind: 'route', value: 'localhost:3000' }],
        }),
      );
    });
  });
  try {
    const limrun = new Limrun({ apiKey: 'key', baseURL: 'https://api.example.test' });
    const mac = await limrun.macosInstances.createClient({
      apiUrl: `http://127.0.0.1:${port}/v1/macos_eu_01h/api`,
      token: 'control',
      logLevel: 'none',
    });
    const tunnel = await mac.startTunnel({ selectors: ['localhost:3000'], resetsInactivityTimeout: false });
    expect(tunnel.tunnelId).toBe('tun-1');
    tunnel.close();
    mac.disconnect();
    expect(seen).toHaveLength(1);
    expect(seen[0]!.path).toBe('/v1/macos_eu_01h/api/tunnel');
    expect(seen[0]!.auth).toBe('Bearer control');
    expect(seen[0]!.start).toMatchObject({
      type: 'start',
      selectors: ['localhost:3000'],
      resetsInactivityTimeout: false,
      inspection: { enabled: true, captureBodies: false },
    });
  } finally {
    for (const client of relay.clients) client.terminate();
    await new Promise<void>((resolve) => relay.close(() => resolve()));
  }
});

test('macOS snapshots are assets listed by kind, with the build they restore onto', async () => {
  const calls: URL[] = [];
  const asset = {
    id: 'asset_1',
    kind: 'MacOSSnapshot',
    name: 'my-mac',
    sha256: 'ab',
    sizeBytes: 10,
    publishedAt: '2026-11-23T00:00:00Z',
    metadata: { compatKey: 'macos-27.2.1', format: 'aar', uncompressedSizeBytes: 20 },
  };
  const client = new Limrun({
    apiKey: 'key',
    baseURL: 'https://api.example.test',
    fetch: async (input) => {
      calls.push(new URL(input.toString()));
      return Response.json([asset]);
    },
  });
  const listed = await client.assets.list({ kindFilter: 'MacOSSnapshot', namePrefixFilter: 'my-' });
  expect(listed[0]!.metadata?.compatKey).toBe('macos-27.2.1');
  expect(calls[0]!.pathname).toBe('/v1/assets');
  expect(calls[0]!.searchParams.get('kindFilter')).toBe('MacOSSnapshot');
  expect(calls[0]!.searchParams.get('namePrefixFilter')).toBe('my-');
});

describe('create with spec.egress.headers', () => {
  let server: import('http').Server;
  let apiUrl: string;
  // The instance's answers to PUT /egress-headers, in order; then 200 with the set.
  let answers: Array<{ status: number; reason: string }> = [];
  const puts: Array<{ auth?: string; body: unknown }> = [];
  const delays = egressHeaderRetry.delaysMs;

  beforeAll(async () => {
    const http = await import('http');
    server = http.createServer((req, res) => {
      let raw = '';
      req.on('data', (chunk) => (raw += chunk));
      req.on('end', () => {
        const body = JSON.parse(raw);
        puts.push({ ...(req.headers.authorization && { auth: req.headers.authorization }), body });
        res.setHeader('Content-Type', 'application/json');
        const answer = answers.shift();
        if (answer) {
          res.statusCode = answer.status;
          res.end(JSON.stringify({ error: true, reason: answer.reason }));
        } else {
          res.end(JSON.stringify({ headers: {}, headersFromSecret: {}, ...body }));
        }
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    apiUrl = `http://127.0.0.1:${(server.address() as import('net').AddressInfo).port}`;
  });
  afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));
  beforeEach(() => {
    answers = [];
    puts.length = 0;
    egressHeaderRetry.delaysMs = [0, 0, 0];
  });
  afterEach(() => (egressHeaderRetry.delaysMs = delays));

  function client() {
    const calls: Array<{ method: string; url: URL; body: any }> = [];
    const instanceCalls: string[] = [];
    const limrun = new Limrun({
      apiKey: 'key',
      baseURL: 'https://api.example.test',
      logLevel: 'off',
      fetch: async (input, init) => {
        const method = init?.method ?? 'GET';
        // The PUT goes through this fetch too; hand it on to the instance's test server.
        if (input.toString().startsWith(apiUrl)) {
          instanceCalls.push(`${method} ${new URL(input.toString()).pathname}`);
          return fetch(input, init);
        }
        calls.push({
          method,
          url: new URL(input.toString()),
          body: init?.body ? JSON.parse(init.body as string) : undefined,
        });
        if (method === 'DELETE') return new Response(null, { status: 204 });
        return Response.json({ ...instance, status: { ...instance.status, apiUrl, token: 'control' } });
      },
    });
    return { limrun, calls, instanceCalls };
  }

  const egressHeaders = {
    domains: ['api.example.com'],
    values: { 'X-Run-Id': 'run-4812' },
    fromSecret: { Authorization: 'name/api-key' },
  };
  const egress = { headers: egressHeaders };
  const wire = {
    domains: ['api.example.com'],
    headers: { 'X-Run-Id': 'run-4812' },
    headersFromSecret: { Authorization: 'name/api-key' },
  };

  test('leaves the set out of the create request, waits, labels, and sends it to the ready instance', async () => {
    const { limrun, calls } = client();
    const created = await limrun.macosInstances.create({
      wait: false,
      metadata: { labels: { env: 'ci' } },
      spec: { inactivityTimeout: '5m', egress },
    });
    expect(created.metadata.id).toBe('macos_eu_01h');
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url.searchParams.get('wait')).toBe('true');
    expect(calls[0]!.body).toEqual({
      metadata: { labels: { env: 'ci', 'egress-headers': egressHeadersLabelValue(egressHeaders) } },
      spec: { inactivityTimeout: '5m' },
    });
    expect(JSON.stringify(calls[0]!.body)).not.toContain('run-4812');
    expect(puts).toEqual([{ auth: 'Bearer control', body: wire }]);
  });

  test("sends the set through the client's fetch", async () => {
    const { limrun, instanceCalls } = client();
    await limrun.macosInstances.create({ spec: { egress } });
    expect(instanceCalls).toEqual(['PUT /egress-headers']);
    expect(puts).toHaveLength(1);
  });

  test('with only fetchOptions, sends the set through the proxy-aware transport with them', async () => {
    const seen: Array<{ call: string; referrerPolicy?: string }> = [];
    const transport = jest.spyOn(nodeProxyTransport, 'fetch').mockImplementation(async (input, init) => {
      const url = new URL(input.toString());
      seen.push({ call: `${init?.method} ${url.pathname}`, referrerPolicy: init?.referrerPolicy as string });
      if (input.toString().startsWith(apiUrl)) return fetch(input, init);
      return Response.json({ ...instance, status: { ...instance.status, apiUrl, token: 'control' } });
    });
    try {
      const limrun = new Limrun({
        apiKey: 'key',
        baseURL: 'https://api.example.test',
        logLevel: 'off',
        fetchOptions: { referrerPolicy: 'no-referrer' },
      });
      await limrun.macosInstances.create({ spec: { egress } });
    } finally {
      transport.mockRestore();
    }
    expect(seen).toEqual([
      { call: 'POST /v1/macos_instances', referrerPolicy: 'no-referrer' },
      { call: 'PUT /egress-headers', referrerPolicy: 'no-referrer' },
    ]);
    expect(puts).toEqual([{ auth: 'Bearer control', body: wire }]);
  });

  test('leaves a create without the set alone', async () => {
    const { limrun, calls } = client();
    await limrun.macosInstances.create({ wait: false, spec: { inactivityTimeout: '5m' } });
    expect(calls[0]!.url.searchParams.get('wait')).toBe('false');
    expect(calls[0]!.body).toEqual({ spec: { inactivityTimeout: '5m' } });
    expect(puts).toEqual([]);
  });

  test('strips an egress without headers and does nothing else', async () => {
    const { limrun, calls } = client();
    await limrun.macosInstances.create({ wait: false, spec: { inactivityTimeout: '5m', egress: {} } });
    expect(calls[0]!.url.searchParams.get('wait')).toBe('false');
    expect(calls[0]!.body).toEqual({ spec: { inactivityTimeout: '5m' } });
    expect(puts).toEqual([]);
  });

  test('retries a 502 and another 5xx, then resolves', async () => {
    answers = [
      { status: 502, reason: 'reading name/api-key timed out' },
      { status: 500, reason: 'boom' },
    ];
    const { limrun, calls } = client();
    await limrun.macosInstances.create({ spec: { egress } });
    expect(puts).toHaveLength(3);
    expect(calls.map((call) => call.method)).toEqual(['POST']);
  });

  test.each([
    [400, 'X-Run-Id is both a value and a secret'],
    [503, 'name/api-key cannot be read'],
  ])(
    'deletes the instance on a %i, without retrying, and rejects with its reason',
    async (status, reason) => {
      answers = [{ status, reason }];
      const { limrun, calls } = client();
      const created = limrun.macosInstances.create({ spec: { egress } });
      await expect(created).rejects.toBeInstanceOf(MacosEgressHeadersError);
      await expect(created).rejects.toMatchObject({
        status,
        deleted: true,
        message: `Setting the egress headers failed: ${status} ${reason}\nDeleted macOS instance macos_eu_01h.`,
      });
      expect(puts).toHaveLength(1);
      expect(calls.map((call) => `${call.method} ${call.url.pathname}`)).toEqual([
        'POST /v1/macos_instances',
        'DELETE /v1/macos_instances/macos_eu_01h',
      ]);
    },
  );

  test('deletes the instance once the retries run out', async () => {
    answers = Array.from({ length: 4 }, () => ({ status: 502, reason: 'timed out' }));
    const { limrun, calls } = client();
    await expect(limrun.macosInstances.create({ spec: { egress } })).rejects.toMatchObject({
      status: 502,
      deleted: true,
    });
    expect(puts).toHaveLength(4);
    expect(calls.at(-1)!.method).toBe('DELETE');
  });

  test('with reuseIfExists, labels the request, sends the set again, and keeps a refused instance', async () => {
    const { limrun, calls } = client();
    await limrun.macosInstances.create({
      reuseIfExists: true,
      metadata: { labels: { env: 'ci' } },
      spec: { egress },
    });
    expect(calls[0]!.url.searchParams.get('reuseIfExists')).toBe('true');
    expect(calls[0]!.body.metadata.labels['egress-headers']).toBe(egressHeadersLabelValue(egressHeaders));
    expect(puts).toHaveLength(1);

    answers = [{ status: 400, reason: 'refused' }];
    await expect(
      limrun.macosInstances.create({
        reuseIfExists: true,
        metadata: { labels: { env: 'ci' } },
        spec: { egress },
      }),
    ).rejects.toMatchObject({
      deleted: false,
      message:
        'Setting the egress headers failed: 400 refused\nmacOS instance macos_eu_01h is still running.',
    });
    expect(calls.map((call) => call.method)).toEqual(['POST', 'POST']);
  });
});

describe('the egress-headers reuse label', () => {
  const label = (set: Parameters<typeof egressHeadersLabelValue>[0]) => egressHeadersLabelValue(set);

  test('changes with the domains, the header names and the secret references', () => {
    const base = label({ domains: ['api.example.com'], values: { 'X-Run-Id': '1' } });
    expect(base).toMatch(/^[0-9a-f]{16}$/);
    for (const set of [
      { domains: ['api.example.org'], values: { 'X-Run-Id': '1' } },
      { domains: ['api.example.com'], values: { 'X-Other': '1' } },
      { domains: ['api.example.com'], values: { 'X-Run-Id': '1' }, fromSecret: { A: 'name/a' } },
    ]) {
      expect(label(set)).not.toBe(base);
    }
    expect(label({ domains: ['a.example'], fromSecret: { A: 'name/a' } })).not.toBe(
      label({ domains: ['a.example'], fromSecret: { A: 'name/b' } }),
    );
  });

  test('is the digest the Go SDK computes', () => {
    expect(
      label({
        domains: ['API.example.com', '*.example.net'],
        values: { 'X-Run-Id': '1', 'x-team': 'a' },
        fromSecret: { Authorization: 'name/api-key&x' },
      }),
    ).toBe('441945f8b48e9924');
    expect(label({ domains: ['a.example'] })).toBe('f82da00d9f4b25e2');
  });

  test('leaves out header values, and the order and case of names', () => {
    expect(label({ domains: ['api.example.com'], values: { 'X-Run-Id': '1', 'X-Team': 'a' } })).toBe(
      label({ domains: ['API.example.com'], values: { 'x-team': 'b', 'X-Run-Id': '2' } }),
    );
  });
});

describe('the residential proxy Limrun runs', () => {
  function recording() {
    const bodies: unknown[] = [];
    const client = new Limrun({
      apiKey: 'key',
      baseURL: 'https://api.example.test',
      fetch: async (_input, init) => {
        bodies.push(JSON.parse(init?.body as string));
        return Response.json({ ...instance, spec: { ...instance.spec, residentialProxy: true } });
      },
    });
    return { client, bodies };
  }

  // An API that predates it ignores an unknown field and would start a Mac that leaves directly.
  test('is asked for as a proxy value an older API refuses, never as a field it would ignore', async () => {
    const { client, bodies } = recording();
    const created = await client.macosInstances.create({
      spec: { residentialProxy: true, inactivityTimeout: '5m' },
    });
    expect(bodies).toEqual([{ spec: { proxy: 'limrun/residential', inactivityTimeout: '5m' } }]);
    expect(created.spec.residentialProxy).toBe(true);
  });

  test('left off, a create sends nothing about it', async () => {
    const { client, bodies } = recording();
    await client.macosInstances.create({ spec: { residentialProxy: false, proxy: 'own' } });
    await client.macosInstances.create({ spec: { tunnel: 'office' } });
    expect(bodies).toEqual([{ spec: { proxy: 'own' } }, { spec: { tunnel: 'office' } }]);
  });

  test('cannot be combined with a proxy of your own or a tunnel', () => {
    const { client, bodies } = recording();
    expect(() => client.macosInstances.create({ spec: { residentialProxy: true, proxy: 'own' } })).toThrow(
      'cannot be combined',
    );
    expect(() =>
      client.macosInstances.create({ spec: { residentialProxy: true, tunnel: 'office' } }),
    ).toThrow('cannot be combined');
    expect(bodies).toEqual([]);
  });
});
