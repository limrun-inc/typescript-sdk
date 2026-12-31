import fs from 'fs';
import os from 'os';
import path from 'path';
import Limrun, { openChromeUrl } from '@limrun/api';

const instance = {
  metadata: { id: 'chrome_eu_01h', organizationId: 'org', createdAt: '2026-12-14T00:00:00Z' },
  spec: { region: 'region-1', inactivityTimeout: '3m' },
  status: {
    state: 'ready',
    apiUrl: 'https://node.example/v1/chrome_eu_01h/api',
    endpointWebSocketUrl: 'wss://node.example/v1/chrome_eu_01h/endpointWebSocket',
    streamToken: 'stream',
  },
};

test('Chrome instances use their own routes, query params and conditional update', async () => {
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
      if (method === 'GET' && url.pathname === '/v1/chrome_instances') {
        // One page: the request for the page after it gets nothing.
        return Response.json(url.searchParams.has('startingAfter') ? [] : [instance]);
      }
      return Response.json(instance);
    },
  });

  await client.chromeInstances.create({
    wait: true,
    reuseIfExists: true,
    metadata: { name: 'u/u1/chrome', labels: { env: 'test' } },
    spec: { inactivityTimeout: '5m', jurisdiction: 'eu' },
  });

  const listed = [];
  for await (const item of client.chromeInstances.list({ state: 'ready', labelSelector: 'env=test' })) {
    listed.push(item.metadata.id);
  }
  expect(listed).toEqual(['chrome_eu_01h']);

  await client.chromeInstances.get('chrome_eu_01h');
  await client.chromeInstances.update('chrome_eu_01h', {
    ifMatch: '"v1"',
    spec: { role: { permissions: [] } },
  });
  await client.chromeInstances.delete('chrome_eu_01h');

  expect(calls.map((call) => `${call.method} ${call.url.pathname}`)).toEqual([
    'POST /v1/chrome_instances',
    'GET /v1/chrome_instances',
    'GET /v1/chrome_instances',
    'GET /v1/chrome_instances/chrome_eu_01h',
    'PATCH /v1/chrome_instances/chrome_eu_01h',
    'DELETE /v1/chrome_instances/chrome_eu_01h',
  ]);
  expect(calls[0]!.url.searchParams.get('wait')).toBe('true');
  expect(calls[0]!.url.searchParams.get('reuseIfExists')).toBe('true');
  expect(calls[0]!.body).toEqual({
    metadata: { name: 'u/u1/chrome', labels: { env: 'test' } },
    spec: { inactivityTimeout: '5m', jurisdiction: 'eu' },
  });
  expect(calls[1]!.url.searchParams.get('state')).toBe('ready');
  expect(calls[1]!.url.searchParams.get('labelSelector')).toBe('env=test');
  expect(calls[2]!.url.searchParams.get('startingAfter')).toBe('chrome_eu_01h');
  expect(calls[4]!.headers.get('if-match')).toBe('"v1"');
  expect(calls[4]!.body).toEqual({ spec: { role: { permissions: [] } } });
});

test("Chrome recordings and tunnel captures are listed from the instance's session artifacts", async () => {
  const urls: string[] = [];
  const client = new Limrun({
    apiKey: 'key',
    baseURL: 'https://api.example.test',
    fetch: async (input) => {
      const url = new URL(input.toString());
      urls.push(url.pathname + url.search);
      return Response.json([]);
    },
  });
  expect(await client.chromeInstances.listRecordings('chrome_eu_01h')).toEqual([]);
  await client.chromeInstances.listSessionArtifacts('chrome_eu_01h', 'networkLog');
  await client.chromeInstances.listSessionArtifacts('chrome_eu_01h');
  expect(urls).toEqual([
    '/v1/chrome_instances/chrome_eu_01h/session_artifacts?kind=recording',
    '/v1/chrome_instances/chrome_eu_01h/session_artifacts?kind=networkLog',
    '/v1/chrome_instances/chrome_eu_01h/session_artifacts',
  ]);
});

test("Chrome console and network captures are listed from the instance's session artifacts", async () => {
  const urls: string[] = [];
  const client = new Limrun({
    apiKey: 'key',
    baseURL: 'https://api.example.test',
    fetch: async (input) => {
      const url = new URL(input.toString());
      urls.push(url.pathname + url.search);
      return Response.json([]);
    },
  });
  await client.chromeInstances.listAppLogs('chrome_eu_01h');
  await client.chromeInstances.listNetworkLogs('chrome_eu_01h');
  expect(urls).toEqual([
    '/v1/chrome_instances/chrome_eu_01h/session_artifacts?kind=appLog',
    '/v1/chrome_instances/chrome_eu_01h/session_artifacts?kind=networkLog',
  ]);
});

// A HAR entry of the browser's own network capture, which names no tunnel.
const browserEntry = {
  startedDateTime: '2026-12-18T00:00:00.000Z',
  time: 12,
  request: {
    method: 'GET',
    url: 'https://example.com/',
    httpVersion: 'HTTP/2.0',
    headers: [],
    queryString: [],
    cookies: [],
    headersSize: -1,
    bodySize: 0,
  },
  response: {
    status: 200,
    statusText: 'OK',
    httpVersion: 'HTTP/2.0',
    headers: [],
    cookies: [],
    content: { size: -1, mimeType: 'text/html' },
    redirectURL: '',
    headersSize: -1,
    bodySize: -1,
  },
  cache: {},
  timings: { blocked: -1, dns: -1, connect: -1, ssl: -1, send: 0, wait: 10, receive: 2 },
  _limrun: {},
};

describe('Chrome client', () => {
  let server: import('http').Server;
  let signaling: import('ws').WebSocketServer;
  let devtools: import('ws').WebSocketServer;
  let apiUrl: string;
  const requests: Array<{ method: string; path: string; auth?: string }> = [];
  // The domains the instance blocks.
  let blocked: string[] = [];
  const signals: Array<Record<string, unknown>> = [];
  // Each DevTools call as [method, sessionId, params], and the Authorization header of each connection.
  const cdpCalls: Array<[string, string | undefined, unknown]> = [];
  const cdpAuth: Array<string | undefined> = [];
  // The targets the browser reports; tests replace them.
  let targets: Array<{ targetId: string; type: string }> = [];

  beforeAll(async () => {
    const http = await import('http');
    const { WebSocketServer } = await import('ws');
    server = http.createServer((req, res) => {
      requests.push({
        method: req.method!,
        path: req.url!,
        ...(req.headers.authorization && { auth: req.headers.authorization }),
      });
      if (req.url === '/blocked-domains') {
        const chunks: Buffer[] = [];
        req.on('data', (chunk) => chunks.push(chunk));
        req.on('end', () => {
          if (req.method === 'PUT') blocked = JSON.parse(Buffer.concat(chunks).toString()).domains;
          res.end(JSON.stringify({ domains: blocked }));
        });
      } else if (req.url === '/files?name=recording_rec-1.mp4') {
        res.setHeader('Content-Type', 'video/mp4');
        res.end('mp4');
      } else if (req.url === '/session/applogs/events' && req.headers.authorization === 'Bearer control') {
        res.setHeader('Content-Type', 'text/event-stream');
        res.write(
          'id: 1\ndata: {"ts":1,"line":"low disk","level":"warning","source":"console"}\n\n' +
            'event: replayed\ndata: {}\n\n',
        );
      } else if (req.url === '/session/network/events?token=control') {
        res.setHeader('Content-Type', 'text/event-stream');
        const frame = { sequence: 1, type: 'complete', requestId: '1', data: browserEntry };
        res.write(`id: 1\ndata: ${JSON.stringify(frame)}\n\n`);
      } else {
        res.statusCode = 404;
        res.end();
      }
    });
    signaling = new WebSocketServer({ noServer: true });
    devtools = new WebSocketServer({ noServer: true });
    server.on('upgrade', (req, socket, head) => {
      const route = new URL(req.url!, 'http://instance').pathname;
      if (route === '/cdp' && req.headers.authorization !== 'Bearer control') {
        socket.end('HTTP/1.1 401 Unauthorized\r\n\r\n');
        return;
      }
      const wss = { '/signaling': signaling, '/cdp': devtools }[route];
      if (!wss) {
        socket.destroy();
        return;
      }
      wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
    });
    signaling.on('connection', (ws) => {
      ws.on('message', (data) => {
        const msg = JSON.parse(data.toString()) as Record<string, any>;
        signals.push(msg);
        const fields =
          msg['type'] === 'screenshot' ?
            { base64: Buffer.from('jpeg').toString('base64'), width: 2, height: 1 }
          : msg['type'] === 'startVideoRecordingSession' || msg['type'] === 'stopVideoRecordingSession' ?
            { recordingId: msg['recordingId'] ?? 'rec-1' }
          : msg['type'] === 'startAppLogCapture' ? { captureId: 'applog-1' }
          : msg['type'] === 'startNetworkCapture' ? { captureId: 'network-1' }
          : {};
        ws.send(JSON.stringify({ type: `${msg['type']}Result`, id: msg['id'], ...fields }));
      });
    });
    // The browser's side of the relay: it answers each call and sends an event before the reply.
    devtools.on('connection', (ws, req: import('http').IncomingMessage) => {
      cdpAuth.push(req.headers.authorization);
      ws.on('message', (data) => {
        const { id, method, params, sessionId } = JSON.parse(data.toString());
        cdpCalls.push([method, sessionId, params]);
        // A browser that never answers this navigation.
        if (method === 'Page.navigate' && params.url === 'https://hangs.example/') return;
        ws.send(JSON.stringify({ method: 'Target.targetInfoChanged', params: {} }));
        const result =
          method === 'Target.getTargets' ? { targetInfos: targets }
          : method === 'Target.attachToTarget' ? { sessionId: `session-${params.targetId}` }
          : method === 'Target.createTarget' ? { targetId: 'new-tab' }
          : method === 'Page.navigate' && params.url === 'https://unknown.invalid/' ?
            { frameId: 'f', errorText: 'net::ERR_NAME_NOT_RESOLVED' }
          : method === 'Page.navigate' ? { frameId: 'f', loaderId: 'l' }
          : {};
        if (method === 'Target.activateTarget' && params.targetId === 'gone') {
          ws.send(JSON.stringify({ id, error: { code: -32602, message: 'No target with given id found' } }));
          return;
        }
        ws.send(JSON.stringify({ id, result }));
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    apiUrl = `http://127.0.0.1:${(server.address() as import('net').AddressInfo).port}`;
  });

  afterAll(async () => {
    for (const client of [...signaling.clients, ...devtools.clients]) client.terminate();
    await new Promise<void>((resolve) => signaling.close(() => resolve()));
    await new Promise<void>((resolve) => devtools.close(() => resolve()));
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  beforeEach(() => {
    requests.length = 0;
    signals.length = 0;
    cdpCalls.length = 0;
    cdpAuth.length = 0;
  });

  // The fields of each signaling request, without the client-chosen id.
  const sent = () => signals.map(({ id, ...rest }) => rest);

  const connect = () =>
    new Limrun({ apiKey: 'key', baseURL: 'https://api.example.test' }).chromeInstances.createClient({
      apiUrl,
      token: 'control',
      logLevel: 'none',
    });

  test('drives the screen with the Windows commands and field names', async () => {
    const chrome = await connect();
    try {
      expect((await chrome.screenshot()).toString()).toBe('jpeg');
      await chrome.tap({ x: 10, y: 20 }, { button: 'right' });
      await chrome.typeText('hi');
      await chrome.pressKey('l', ['meta']);
      await chrome.scroll({ dy: 120, at: { x: 5, y: 6 } });
      await chrome.drag({ x: 1, y: 2 }, { x: 3, y: 4 }, { durationMs: 100 });

      expect(sent()).toEqual([
        { type: 'screenshot' },
        { type: 'tap', x: 10, y: 20, button: 'right' },
        { type: 'typeText', text: 'hi' },
        { type: 'pressKey', key: 'l', modifiers: ['meta'] },
        { type: 'scroll', dx: 0, dy: 120, coordinate: [5, 6] },
        { type: 'drag', fromX: 1, fromY: 2, toX: 3, toY: 4, durationMs: 100 },
      ]);
      // The browser runs no apps, so the client has none of the desktop app commands.
      expect(chrome).not.toHaveProperty('launchApp');
      expect(chrome).not.toHaveProperty('listApps');
    } finally {
      chrome.disconnect();
    }
    expect(chrome.getConnectionState()).toBe('disconnected');
  });

  test('records the screen with the Windows commands and downloads the MP4 from the instance', async () => {
    const chrome = await connect();
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chrome-recording-'));
    try {
      expect(await chrome.startRecording({ quality: 8, persist: { ttlSeconds: 600 } })).toBe('rec-1');
      const localPath = path.join(dir, 'run.mp4');
      const url = await chrome.stopRecording(undefined, {
        localPath,
        presignedUrl: 'https://bucket.example/put',
      });
      expect(url).toBe(`${apiUrl}/files?name=recording_rec-1.mp4`);
      expect(fs.readFileSync(localPath, 'utf8')).toBe('mp4');

      expect(sent()).toEqual([
        { type: 'startVideoRecordingSession', quality: 8, persist: true, ttlSeconds: 600 },
        { type: 'stopVideoRecordingSession', upload: { presignedUrl: 'https://bucket.example/put' } },
      ]);
      expect(requests).toEqual([
        { method: 'GET', path: '/files?name=recording_rec-1.mp4', auth: 'Bearer control' },
      ]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
      chrome.disconnect();
    }
  });

  test('changes the blocked domains of the running browser', async () => {
    const chrome = await connect();
    try {
      await chrome.setBlockedDomains(['facebook.com', '*.facebook.com']);
      expect(await chrome.getBlockedDomains()).toEqual(['facebook.com', '*.facebook.com']);
      // An empty list is a change too, not a read.
      expect(await chrome.setBlockedDomains([])).toEqual([]);
      expect(await chrome.getBlockedDomains()).toEqual([]);
      expect(requests[0]).toEqual({ method: 'PUT', path: '/blocked-domains', auth: 'Bearer control' });
    } finally {
      chrome.disconnect();
    }
  });

  test("captures the console and network with the other platforms' commands and streams", async () => {
    const chrome = await connect();
    try {
      expect(await chrome.startAppLogCapture({ persist: { ttlSeconds: 600 } })).toBe('applog-1');
      const lines: unknown[] = [];
      await new Promise<void>((resolve, reject) => {
        const close = chrome.streamAppLogCapture({
          onLine: (line) => lines.push(line),
          onReplayed: () => {
            close();
            resolve();
          },
          onError: reject,
        });
      });
      expect(lines).toEqual([{ ts: 1, line: 'low disk', level: 'warning', source: 'console' }]);
      await chrome.stopAppLogCapture();

      expect(await chrome.startNetworkCapture({ persist: true, bodyLimit: 1024 })).toBe('network-1');
      const entry = await new Promise<unknown>((resolve, reject) => {
        const close = chrome.streamNetworkCapture({
          onEvent: (event) => {
            if (event.type !== 'complete') return;
            close();
            resolve(event.data);
          },
          onError: reject,
        });
      });
      expect(entry).toEqual(browserEntry);
      await chrome.stopNetworkCapture();
      expect(() => chrome.startNetworkCapture({ bodyLimit: -1 })).toThrow('bodyLimit');

      expect(sent()).toEqual([
        { type: 'startAppLogCapture', persist: true, ttlSeconds: 600 },
        { type: 'stopAppLogCapture' },
        { type: 'startNetworkCapture', persist: true, bodyLimit: 1024 },
        { type: 'stopNetworkCapture' },
      ]);
    } finally {
      chrome.disconnect();
    }
  });

  test('opens a URL in the first tab through the DevTools relay and brings the tab to the front', async () => {
    targets = [
      { targetId: 'worker', type: 'service_worker' },
      { targetId: 'tab-1', type: 'page' },
      { targetId: 'tab-2', type: 'page' },
    ];
    const chrome = await connect();
    try {
      await chrome.openUrl('https://example.com/');
      expect(cdpAuth).toEqual(['Bearer control']);
      expect(cdpCalls).toEqual([
        ['Target.getTargets', undefined, {}],
        ['Target.attachToTarget', undefined, { targetId: 'tab-1', flatten: true }],
        ['Page.navigate', 'session-tab-1', { url: 'https://example.com/' }],
        ['Target.activateTarget', undefined, { targetId: 'tab-1' }],
      ]);
      // Navigation goes over its own connection, not the signaling socket.
      expect(signals).toEqual([]);
    } finally {
      chrome.disconnect();
    }
  });

  test('opens a blank tab and navigates it when the browser has none', async () => {
    targets = [{ targetId: 'worker', type: 'service_worker' }];
    await openChromeUrl({ apiUrl, token: 'control' }, 'https://example.com/');
    expect(cdpCalls).toEqual([
      ['Target.getTargets', undefined, {}],
      ['Target.createTarget', undefined, { url: 'about:blank' }],
      ['Target.attachToTarget', undefined, { targetId: 'new-tab', flatten: true }],
      ['Page.navigate', 'session-new-tab', { url: 'https://example.com/' }],
      ['Target.activateTarget', undefined, { targetId: 'new-tab' }],
    ]);
    // It needs no signaling connection.
    expect(signals).toEqual([]);
  });

  test('rejects a URL that cannot load in a new tab without bringing the tab to the front', async () => {
    targets = [];
    await expect(openChromeUrl({ apiUrl, token: 'control' }, 'https://unknown.invalid/')).rejects.toThrow(
      'Chrome could not open https://unknown.invalid/: net::ERR_NAME_NOT_RESOLVED',
    );
    expect(cdpCalls.map(([method]) => method)).toEqual([
      'Target.getTargets',
      'Target.createTarget',
      'Target.attachToTarget',
      'Page.navigate',
    ]);
  });

  test('gives up on a browser that does not answer in time', async () => {
    targets = [{ targetId: 'tab-1', type: 'page' }];
    await expect(
      openChromeUrl({ apiUrl, token: 'control' }, 'https://hangs.example/', { timeoutMs: 200 }),
    ).rejects.toThrow('openUrl timed out after 200 ms');
    expect(cdpCalls.map(([method]) => method)).toEqual([
      'Target.getTargets',
      'Target.attachToTarget',
      'Page.navigate',
    ]);
  });

  test('refuses an empty URL before connecting', async () => {
    await expect(openChromeUrl({ apiUrl, token: 'control' }, '')).rejects.toThrow('url must not be empty');
    expect(cdpAuth).toEqual([]);
  });

  test('rejects a URL the browser cannot load and a call the browser refuses', async () => {
    const chrome = await connect();
    try {
      targets = [{ targetId: 'tab-1', type: 'page' }];
      await expect(chrome.openUrl('https://unknown.invalid/')).rejects.toThrow(
        'Chrome could not open https://unknown.invalid/: net::ERR_NAME_NOT_RESOLVED',
      );
      targets = [{ targetId: 'gone', type: 'page' }];
      await expect(chrome.openUrl('https://example.com/')).rejects.toThrow(
        'Target.activateTarget failed: No target with given id found',
      );
    } finally {
      chrome.disconnect();
    }
  });

  test('refuses to open a URL with a token the relay does not accept', async () => {
    const limrun = new Limrun({ apiKey: 'key', baseURL: 'https://api.example.test' });
    const chrome = await limrun.chromeInstances.createClient({ apiUrl, token: 'other', logLevel: 'none' });
    try {
      await expect(chrome.openUrl('https://example.com/')).rejects.toThrow(
        'DevTools connection failed: Unexpected server response: 401',
      );
      expect(cdpCalls).toEqual([]);
    } finally {
      chrome.disconnect();
    }
  });
});

test('a Chrome instance asks for the residential proxy as a proxy value an older API refuses', async () => {
  const bodies: unknown[] = [];
  const client = new Limrun({
    apiKey: 'key',
    baseURL: 'https://api.example.test',
    fetch: async (_input, init) => {
      bodies.push(JSON.parse(init?.body as string));
      return Response.json({ ...instance, spec: { ...instance.spec, residentialProxy: true } });
    },
  });
  const created = await client.chromeInstances.create({ spec: { residentialProxy: true } });
  await client.chromeInstances.create({ spec: { proxy: 'office' } });
  expect(bodies).toEqual([{ spec: { proxy: 'limrun/residential' } }, { spec: { proxy: 'office' } }]);
  expect(created.spec.residentialProxy).toBe(true);
});

test('stealth stands for a residential address, hidden automation and a matching time zone and locale', async () => {
  const bodies: unknown[] = [];
  const client = new Limrun({
    apiKey: 'key',
    baseURL: 'https://api.example.test',
    fetch: async (_input, init) => {
      bodies.push(JSON.parse(init?.body as string));
      return Response.json(instance);
    },
  });
  await client.chromeInstances.create({ spec: { stealth: true } });
  await client.chromeInstances.create({ spec: { stealth: true, proxyCountry: 'DE' } });
  await client.chromeInstances.create({
    spec: { stealth: true, proxyCountry: 'US', timezone: 'America/Denver', hideAutomation: false },
  });
  await client.chromeInstances.create({
    spec: { stealth: true, proxyCountry: 'FR', timezone: 'Europe/Paris', locale: 'fr-FR' },
  });
  await client.chromeInstances.create({ spec: { stealth: false } });
  const home = (country: string, timezone: string, locale: string, hideAutomation = true) => ({
    spec: { proxy: `limrun/residential/${country}`, hideAutomation, timezone, locale },
  });
  expect(bodies).toEqual([
    home('US', 'America/New_York', 'en-US'),
    home('DE', 'Europe/Berlin', 'de-DE'),
    home('US', 'America/Denver', 'en-US', false),
    home('FR', 'Europe/Paris', 'fr-FR'),
    { spec: {} },
  ]);

  const create = async (spec: object) => client.chromeInstances.create({ spec: { stealth: true, ...spec } });
  await expect(create({ proxy: 'office' })).rejects.toThrow('cannot be combined with spec.proxy');
  await expect(create({ tunnel: 'office' })).rejects.toThrow('cannot be combined with spec.proxy');
  await expect(create({ proxyCountry: 'FR' })).rejects.toThrow('no time zone and locale for FR');
  await expect(create({ proxyCountry: 'de' })).rejects.toThrow('spec.stealth');
  expect(bodies).toHaveLength(5);
});

// The browser's tunnel inspects HTTP by default, without bodies, as the other products' tunnels do.
test('a Chrome tunnel dials the instance with its token and inspects by default', async () => {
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
    const browser = await limrun.chromeInstances.createClient({
      apiUrl: `http://127.0.0.1:${port}/v1/chrome_eu_01h/api`,
      token: 'control',
      logLevel: 'none',
    });
    const tunnel = await browser.startTunnel({ selectors: ['localhost:3000'] });
    expect(tunnel.tunnelId).toBe('tun-1');
    tunnel.close();
    browser.disconnect();
    expect(seen).toHaveLength(1);
    expect(seen[0]!.path).toBe('/v1/chrome_eu_01h/api/tunnel');
    expect(seen[0]!.auth).toBe('Bearer control');
    expect(seen[0]!.start).toMatchObject({
      type: 'start',
      selectors: ['localhost:3000'],
      inspection: { enabled: true, captureBodies: false },
    });
  } finally {
    for (const client of relay.clients) client.terminate();
    await new Promise<void>((resolve) => relay.close(() => resolve()));
  }
});

test.each([true, false, undefined])('Chrome CAPTCHA option preserves %s on the wire', async (enabled) => {
  let sent: { spec?: { solveCaptchas?: boolean } } = {};
  const client = new Limrun({
    apiKey: 'key',
    baseURL: 'https://api.example.test',
    fetch: async (_input, init) => {
      sent = JSON.parse(init!.body as string);
      return Response.json(instance);
    },
  });
  await client.chromeInstances.create({ spec: enabled === undefined ? {} : { solveCaptchas: enabled } });
  expect(sent.spec?.solveCaptchas).toBe(enabled);
  expect(Object.prototype.hasOwnProperty.call(sent.spec ?? {}, 'solveCaptchas')).toBe(enabled !== undefined);
});
