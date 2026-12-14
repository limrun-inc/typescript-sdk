import http from 'http';
import type { AddressInfo, Socket } from 'net';
import { WebSocketServer, type WebSocket } from 'ws';
import {
  DESTINATION_TUNNEL_VERSION,
  destinationTunnelConfigHash,
  type DestinationTunnelClientMessage,
} from '../src/destination-tunnel';
import { runTunnel, type TunnelConnector, type TunnelConnectorEvent } from '../src/tunnel-connector';
import { VERSION } from '../src/version';

type Message = Record<string, unknown> & { type: string };

/** Fake backend: the control WebSocket of one tunnel name. */
class FakeBackend {
  readonly messages: Message[] = [];
  readonly upgrades: Array<{ url: string; authorization: string | undefined }> = [];
  readonly userAgents: Array<string | undefined> = [];
  readonly closeCodes: number[] = [];
  rejectStatus: number | undefined;
  socket: WebSocket | undefined;
  private readonly server = http.createServer();
  private readonly wss = new WebSocketServer({ noServer: true });

  constructor() {
    this.server.on('upgrade', (request, socket: Socket, head) => {
      this.upgrades.push({ url: request.url ?? '', authorization: request.headers.authorization });
      this.userAgents.push(request.headers['user-agent']);
      if (this.rejectStatus !== undefined) {
        const body = `refused with ${this.rejectStatus}\n`;
        socket.end(
          `HTTP/1.1 ${this.rejectStatus} Refused\r\nConnection: close\r\n` +
            `Content-Type: text/plain; charset=utf-8\r\nContent-Length: ${body.length}\r\n\r\n${body}`,
        );
        return;
      }
      this.wss.handleUpgrade(request, socket, head, (webSocket) => {
        this.socket = webSocket;
        webSocket.on('message', (raw) => this.messages.push(JSON.parse(raw.toString()) as Message));
        webSocket.on('close', (code) => this.closeCodes.push(code));
      });
    });
  }

  async listen(): Promise<string> {
    await new Promise<void>((resolve) => this.server.listen(0, '127.0.0.1', resolve));
    return `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
  }

  send(message: Message): void {
    this.socket!.send(JSON.stringify(message));
  }

  of(type: string): Message[] {
    return this.messages.filter((message) => message.type === type);
  }

  async close(): Promise<void> {
    for (const socket of this.wss.clients) socket.terminate();
    await new Promise<void>((resolve) => this.wss.close(() => resolve()));
    await new Promise<void>((resolve) => this.server.close(() => resolve()));
  }
}

interface PodInstance {
  upgrades: number;
  /** The Authorization header of every tunnel upgrade. */
  authorizations: Array<string | undefined>;
  /** The User-Agent header of every tunnel upgrade. */
  userAgents: Array<string | undefined>;
  starts: DestinationTunnelClientMessage[];
  deletes: string[];
  statusCalls: number;
  live?: { socket: WebSocket; tunnelId: string; name?: string };
  closedTunnels: string[];
  /** Refuse the tunnel upgrade with this HTTP status. */
  upgradeStatus?: number;
  /** Session error code for the nth start (1-based); undefined accepts it. */
  rejectStart?: (attempt: number) => string | undefined;
  /** Overrides the status body derived from the live session. */
  status?: (call: number) => unknown;
}

/** Fake instance pods behind one router: `<base>/<instanceId>/tunnel...`. */
class FakePod {
  readonly instances = new Map<string, PodInstance>();
  private readonly server: http.Server;
  private readonly wss = new WebSocketServer({ noServer: true });
  private nextTunnel = 0;

  constructor() {
    this.server = http.createServer((request, response) => {
      const [, instanceId, , tunnelId] = (request.url ?? '').split('/');
      const instance = this.instance(instanceId!);
      if (request.method === 'GET') {
        instance.statusCalls++;
        const body =
          instance.status?.(instance.statusCalls) ??
          (instance.live ? { active: activeStatus(instance.live.tunnelId, instance.live.name) } : {});
        response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(body));
        return;
      }
      const stopped = decodeURIComponent(tunnelId!);
      instance.deletes.push(stopped);
      const live = instance.live;
      if (live?.tunnelId === stopped) live.socket.close();
      response.writeHead(204).end();
    });
    this.server.on('upgrade', (request, socket: Socket, head) => {
      const instance = this.instance((request.url ?? '').split('/')[1]!);
      instance.upgrades++;
      instance.authorizations.push(request.headers.authorization);
      instance.userAgents.push(request.headers['user-agent']);
      if (instance.upgradeStatus !== undefined) {
        socket.end(
          `HTTP/1.1 ${instance.upgradeStatus} Refused\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`,
        );
        return;
      }
      this.wss.handleUpgrade(request, socket, head, (webSocket) => {
        webSocket.once('message', (raw) => {
          const start = JSON.parse(raw.toString()) as DestinationTunnelClientMessage;
          if (start.type !== 'start') throw new Error('expected START');
          instance.starts.push(start);
          const code = instance.rejectStart?.(instance.starts.length);
          if (code) {
            webSocket.send(JSON.stringify({ type: 'error', code }));
            webSocket.close();
            return;
          }
          const tunnelId = `tun-${++this.nextTunnel}`;
          instance.live = { socket: webSocket, tunnelId, ...(start.name ? { name: start.name } : {}) };
          webSocket.on('close', () => {
            instance.closedTunnels.push(tunnelId);
            if (instance.live?.tunnelId === tunnelId) delete instance.live;
          });
          webSocket.send(
            JSON.stringify({
              type: 'ready',
              version: DESTINATION_TUNNEL_VERSION,
              tunnelId,
              selectors: [],
              configHash: destinationTunnelConfigHash(start.selectors, start.inspection),
            }),
          );
        });
      });
    });
  }

  instance(instanceId: string): PodInstance {
    let instance = this.instances.get(instanceId);
    if (!instance) {
      instance = {
        upgrades: 0,
        authorizations: [],
        userAgents: [],
        starts: [],
        deletes: [],
        statusCalls: 0,
        closedTunnels: [],
      };
      this.instances.set(instanceId, instance);
    }
    return instance;
  }

  async listen(): Promise<void> {
    await new Promise<void>((resolve) => this.server.listen(0, '127.0.0.1', resolve));
  }

  url(instanceId: string): string {
    return `http://127.0.0.1:${(this.server.address() as AddressInfo).port}/${instanceId}`;
  }

  async close(): Promise<void> {
    for (const socket of this.wss.clients) socket.terminate();
    await new Promise<void>((resolve) => this.wss.close(() => resolve()));
    await new Promise<void>((resolve) => this.server.close(() => resolve()));
  }
}

function activeStatus(tunnelId: string, name?: string, state = 'ready'): unknown {
  return {
    tunnelId,
    ...(name ? { name } : {}),
    state,
    selectors: [],
    inspection: {
      enabled: true,
      captureBodies: false,
      maxBodyBytes: 10 * 1024 * 1024,
      persist: false,
      ttlSeconds: 259200,
    },
  };
}

async function waitFor(predicate: () => boolean, timeoutMs = 3_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!predicate()) {
    if (Date.now() >= deadline) throw new Error('waitFor timed out');
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

describe('tunnel connector', () => {
  let backend: FakeBackend;
  let pod: FakePod;
  let baseURL: string;
  let connector: TunnelConnector | undefined;
  let events: TunnelConnectorEvent[];

  beforeEach(async () => {
    backend = new FakeBackend();
    pod = new FakePod();
    baseURL = await backend.listen();
    await pod.listen();
    events = [];
  });

  afterEach(async () => {
    jest.useRealTimers();
    await connector?.close();
    connector = undefined;
    await Promise.all([backend.close(), pod.close()]);
  });

  function connect(
    options: { replace?: boolean; resetsInactivityTimeout?: boolean; userAgent?: string } = {},
  ): TunnelConnector {
    connector = runTunnel({
      token: 'lim_tunnel_token',
      baseURL,
      organizationId: 'org_1',
      tunnelId: 'tunnel_1',
      hostname: 'test-host',
      clientVersion: '9.9.9',
      logLevel: 'none',
      onEvent: (event) => events.push(event),
      ...options,
    });
    return connector;
  }

  const tokenExpiresAt = '2099-01-01T00:00:00Z';

  async function activate(): Promise<void> {
    await waitFor(() => backend.of('hello').length === 1);
    backend.send({
      type: 'active',
      sessionId: 'session-1',
      leaseSeconds: 30,
      name: 'staging',
      tokenExpiresAt,
    });
  }

  /** A connector that holds the name and serves ios_1. */
  async function connectAttached(): Promise<void> {
    connect();
    await activate();
    attach('ios_1');
    await waitFor(() => backend.of('attached').length === 1);
  }

  function attach(
    instanceId: string,
    overrides: { platform?: string; selectors?: string[]; token?: string; expiresInSeconds?: number } = {},
  ): void {
    backend.send({
      type: 'attach',
      instanceId,
      platform: 'ios',
      url: pod.url(instanceId),
      selectors: ['localhost:3000'],
      token: 'tok',
      expiresInSeconds: 300,
      ...overrides,
    });
  }

  function refresh(instanceId: string, token: string): void {
    backend.send({ type: 'token', instanceId, token, expiresInSeconds: 300 });
  }

  function attachFailed(instanceId: string): Message | undefined {
    return backend
      .of('attachFailed')
      .find((message) => message['instanceId'] === instanceId && message['terminal']);
  }

  test('asks every instance tunnel not to reset the inactivity timeout when told', async () => {
    connect({ resetsInactivityTimeout: false });
    await activate();
    attach('ios_1');
    await waitFor(() => backend.of('attached').length === 1);

    expect(pod.instance('ios_1').starts).toEqual([
      expect.objectContaining({ type: 'start', name: 'staging', resetsInactivityTimeout: false }),
    ]);
  });

  test('sends the caller prefix before the SDK User-Agent on the control and instance sockets', async () => {
    connect({ userAgent: 'my-app/1.0' });
    await activate();
    attach('ios_1');
    await waitFor(() => backend.of('attached').length === 1);

    const userAgent = `my-app/1.0 Limrun/JS ${VERSION}`;
    expect(backend.userAgents).toEqual([userAgent]);
    expect(pod.instance('ios_1').userAgents).toEqual([userAgent]);
  });

  test('says hello, attaches with the tunnel name, and confirms the tunnel ID', async () => {
    await connectAttached();

    expect(backend.upgrades).toEqual([
      { url: '/v1/organizations/org_1/tunnels/tunnel_1/connect', authorization: 'Bearer lim_tunnel_token' },
    ]);
    expect(backend.of('hello')).toEqual([
      {
        type: 'hello',
        version: 2,
        replace: false,
        attached: [],
        client: { hostname: 'test-host', version: '9.9.9' },
      },
    ]);
    const instance = pod.instance('ios_1');
    expect(instance.starts).toEqual([
      expect.objectContaining({ type: 'start', selectors: ['localhost:3000'], name: 'staging' }),
    ]);
    // The instance is opened with the attach token the hub sent for it, never the tunnel token.
    expect(instance.authorizations).toEqual(['Bearer tok']);
    expect(backend.of('attached')).toEqual([{ type: 'attached', instanceId: 'ios_1', tunnelId: 'tun-1' }]);
    expect(events).toEqual([
      { type: 'active', sessionId: 'session-1', name: 'staging' },
      { type: 'attached', instanceId: 'ios_1', tunnelId: 'tun-1' },
    ]);
  });

  test('resumes after a server restart with its session, keeping instance tunnels', async () => {
    connect({ replace: true });
    await activate();
    attach('ios_1');
    await waitFor(() => backend.of('attached').length === 1);

    backend.socket!.close(1012);
    await waitFor(() => backend.of('hello').length === 2);

    expect(backend.of('hello')[0]).toMatchObject({ replace: true, attached: [] });
    expect(backend.of('hello')[1]).toEqual({
      type: 'hello',
      version: 2,
      replace: false,
      sessionId: 'session-1',
      attached: ['ios_1'],
      client: { hostname: 'test-host', version: '9.9.9' },
    });
    expect(events).toContainEqual(
      expect.objectContaining({ type: 'reconnecting', reason: expect.any(String) }),
    );
    const instance = pod.instance('ios_1');
    expect(instance.upgrades).toBe(1);
    expect(instance.closedTunnels).toEqual([]);
  });

  test('confirms a replayed attach without opening another tunnel', async () => {
    await connectAttached();
    attach('ios_1');
    await waitFor(() => backend.of('attached').length === 2);

    expect(backend.of('attached')).toEqual([
      { type: 'attached', instanceId: 'ios_1', tunnelId: 'tun-1' },
      { type: 'attached', instanceId: 'ios_1', tunnelId: 'tun-1' },
    ]);
    expect(pod.instance('ios_1').upgrades).toBe(1);
  });

  test('closes the instance tunnel on detach and forgets the instance', async () => {
    await connectAttached();

    backend.send({ type: 'detach', instanceId: 'ios_1', reason: 'terminated' });
    await waitFor(() => pod.instance('ios_1').closedTunnels.length === 1);
    expect(events).toContainEqual({ type: 'detached', instanceId: 'ios_1', reason: 'terminated' });

    attach('ios_1');
    await waitFor(() => backend.of('attached').length === 2);
    expect(backend.of('attached')[1]).toEqual({ type: 'attached', instanceId: 'ios_1', tunnelId: 'tun-2' });
  });

  test('ends on revoked and closes every instance tunnel without reconnecting', async () => {
    const { closed } = connect();
    await activate();
    attach('ios_1');
    await waitFor(() => backend.of('attached').length === 1);

    backend.send({ type: 'revoked', reason: 'replaced' });
    await expect(closed).rejects.toThrow('tunnel staging: another connector replaced this one');
    await waitFor(() => pod.instance('ios_1').closedTunnels.length === 1);
    await new Promise((resolve) => setTimeout(resolve, 800));
    expect(backend.upgrades).toHaveLength(1);
  });

  test('waits in standby and reports each holder once', async () => {
    connect();
    await waitFor(() => backend.of('hello').length === 1);
    const holder = { hostname: 'other-host', since: '2026-10-08T10:00:00Z' };
    backend.send({ type: 'standby', holder });
    backend.send({ type: 'standby', holder });
    backend.send({ type: 'standby', holder: { ...holder, since: '2026-10-08T11:00:00Z' } });
    await waitFor(() => events.length === 2);
    await new Promise((resolve) => setTimeout(resolve, 100));

    expect(events).toEqual([
      { type: 'standby', holder },
      { type: 'standby', holder: { ...holder, since: '2026-10-08T11:00:00Z' } },
    ]);
    expect(pod.instances.size).toBe(0);
  });

  test('stops a dead predecessor tunnel of the same name as the confirmed holder', async () => {
    const instance = pod.instance('ios_1');
    instance.rejectStart = (attempt) => (attempt === 1 ? 'already_active' : undefined);
    instance.status = (call) => (call === 1 ? { active: activeStatus('tun-old', 'staging') } : undefined);
    await connectAttached();

    expect(instance.deletes).toEqual(['tun-old']);
    expect(instance.starts).toHaveLength(2);
    expect(backend.of('attachFailed')).toEqual([]);
  });

  test('waits for a reclaimed tunnel that is still stopping', async () => {
    const instance = pod.instance('ios_1');
    instance.rejectStart = (attempt) => (attempt <= 2 ? 'already_active' : undefined);
    instance.status = (call) =>
      call === 1 ? { active: activeStatus('tun-old', 'staging') }
      : call === 2 ? { active: activeStatus('tun-old', 'staging', 'stopping') }
      : undefined;
    await connectAttached();

    expect(instance.deletes).toEqual(['tun-old']);
    expect(instance.starts).toHaveLength(3);
    expect(backend.of('attachFailed')).toEqual([
      expect.objectContaining({ instanceId: 'ios_1', code: 'already_active', terminal: false }),
    ]);
  });

  test('redials a dropped instance only once a renewal confirms the lease again', async () => {
    connect();
    await waitFor(() => backend.of('hello').length === 1);
    backend.send({ type: 'active', sessionId: 'session-1', leaseSeconds: 1, name: 'staging' });
    attach('ios_1');
    await waitFor(() => backend.of('attached').length === 1);
    const instance = pod.instance('ios_1');
    await new Promise((resolve) => setTimeout(resolve, 1_100));
    instance.live!.socket.close();

    await waitFor(() => backend.of('attachFailed').length === 1);
    expect(backend.of('attachFailed')[0]).toMatchObject({ code: 'not_holder', terminal: false });
    expect(instance.upgrades).toBe(1);

    backend.send({ type: 'active', sessionId: 'session-1', leaseSeconds: 30, name: 'staging' });
    await waitFor(() => backend.of('attached').length === 2, 6_000);
    expect(instance.upgrades).toBe(2);
    expect(instance.deletes).toEqual([]);
  });

  test('retries an instance that cannot start a tunnel yet', async () => {
    const instance = pod.instance('ios_1');
    instance.rejectStart = (attempt) => (attempt === 1 ? 'unavailable' : undefined);
    await connectAttached();

    expect(instance.starts).toHaveLength(2);
    expect(backend.of('attachFailed')).toEqual([
      expect.objectContaining({ instanceId: 'ios_1', code: 'unavailable', terminal: false }),
    ]);
  });

  test('stops its own dropped tunnel when the instance still holds it', async () => {
    await connectAttached();
    const instance = pod.instance('ios_1');
    const first = instance.live!.tunnelId;
    // The instance has not noticed the dead socket yet.
    instance.status = (call) => (call <= 2 ? { active: activeStatus(first, 'staging') } : {});
    instance.rejectStart = (attempt) => (attempt === 2 ? 'already_active' : undefined);
    instance.live!.socket.close();

    // Two backoff steps: the redial after the drop, then the one after the stop.
    await waitFor(() => backend.of('attached').length === 2, 6_000);
    expect(instance.deletes).toEqual([first]);
    expect(attachFailed('ios_1')).toBeUndefined();
  });

  test('yields when another holder took over its dropped tunnel', async () => {
    await connectAttached();
    const instance = pod.instance('ios_1');
    instance.status = () => ({ active: activeStatus('tun-other', 'staging') });
    instance.live!.socket.close();

    await waitFor(() => attachFailed('ios_1') !== undefined);
    expect(attachFailed('ios_1')).toEqual({
      type: 'attachFailed',
      instanceId: 'ios_1',
      code: 'taken_over',
      message: 'another connector for this tunnel took the instance over',
      terminal: true,
    });
    expect(instance.upgrades).toBe(1);
    expect(instance.deletes).toEqual([]);
  });

  test('yields when a retry after a drop meets another holder', async () => {
    await connectAttached();
    const instance = pod.instance('ios_1');
    instance.rejectStart = (attempt) => (attempt === 2 ? 'already_active' : undefined);
    instance.status = (call) => (call === 1 ? {} : { active: activeStatus('tun-other', 'staging') });
    instance.live!.socket.close();

    await waitFor(() => attachFailed('ios_1') !== undefined);
    expect(attachFailed('ios_1')).toMatchObject({ code: 'taken_over', terminal: true });
    expect(instance.deletes).toEqual([]);
  });

  test('reports instance_busy when the instance has a tunnel of another name', async () => {
    const instance = pod.instance('ios_1');
    instance.rejectStart = () => 'already_active';
    instance.status = () => ({ active: activeStatus('tun-cli') });
    connect();
    await activate();
    attach('ios_1');
    await waitFor(() => attachFailed('ios_1') !== undefined);

    expect(attachFailed('ios_1')).toEqual({
      type: 'attachFailed',
      instanceId: 'ios_1',
      code: 'instance_busy',
      message: 'the instance already has another tunnel',
      terminal: true,
    });
    expect(instance.deletes).toEqual([]);
    expect(events).toContainEqual({
      type: 'attachFailed',
      instanceId: 'ios_1',
      code: 'instance_busy',
      message: 'the instance already has another tunnel',
    });
  });

  test('gives up on an instance the router no longer knows', async () => {
    pod.instance('ios_1').upgradeStatus = 404;
    connect();
    await activate();
    attach('ios_1');
    await waitFor(() => attachFailed('ios_1') !== undefined);

    expect(attachFailed('ios_1')).toMatchObject({ code: 'instance_gone', terminal: true });
    expect(pod.instance('ios_1').upgrades).toBe(1);
  });

  test('gives up after five minutes of failed attempts', async () => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] });
    const instance = pod.instance('ios_1');
    instance.upgradeStatus = 503;
    const settle = async (predicate: () => boolean): Promise<void> => {
      for (let spin = 0; spin < 10_000 && !predicate(); spin++) {
        await new Promise((resolve) => setImmediate(resolve));
      }
      if (!predicate()) throw new Error('settle timed out');
    };
    connect();
    await settle(() => backend.of('hello').length === 1);
    backend.send({ type: 'active', sessionId: 'session-1', leaseSeconds: 30, name: 'staging' });
    attach('ios_1');
    const startedAt = Date.now();

    for (let step = 0; step < 200 && !attachFailed('ios_1'); step++) {
      await settle(() => instance.upgrades > 0 && backend.of('attachFailed').length === instance.upgrades);
      // The server renews the lease every 10s, which keeps the connector the
      // holder, and refreshes the instance's token.
      backend.send({ type: 'active', sessionId: 'session-1', leaseSeconds: 30, name: 'staging' });
      attach('ios_1');
      await jest.advanceTimersByTimeAsync(5_000);
    }

    expect(attachFailed('ios_1')).toMatchObject({ code: 'attach_timeout', terminal: true });
    expect(Date.now() - startedAt).toBeGreaterThanOrEqual(5 * 60_000);
    expect(backend.of('attachFailed').filter((message) => !message['terminal']).length).toBeGreaterThan(5);
    await connector!.close();
  });

  test('ends when the API refuses the upgrade with 403', async () => {
    backend.rejectStatus = 403;
    const { closed } = connect();

    // The name arrives with the first active; until then the ID names the tunnel.
    await expect(closed).rejects.toThrow(
      'tunnel tunnel_1: the server refused the connection (HTTP 403: refused with 403)',
    );
    await new Promise((resolve) => setTimeout(resolve, 800));
    expect(backend.upgrades).toHaveLength(1);
  });

  test.each([429, 503])('retries when the API answers the upgrade with %d', async (status) => {
    backend.rejectStatus = status;
    connect();
    await waitFor(() => backend.upgrades.length >= 2);
    backend.rejectStatus = undefined;
    await waitFor(() => backend.of('hello').length === 1);
  });

  test('opens a dropped tunnel again with the latest token', async () => {
    await connectAttached();
    const instance = pod.instance('ios_1');
    refresh('ios_1', 'tok-2');
    await new Promise((resolve) => setTimeout(resolve, 100));
    // A refresh is not an attach: nothing is reported or reopened.
    expect(backend.of('attached')).toHaveLength(1);
    expect(instance.upgrades).toBe(1);

    instance.live!.socket.close();
    await waitFor(() => backend.of('attached').length === 2, 6_000);
    expect(instance.authorizations).toEqual(['Bearer tok', 'Bearer tok-2']);
  });

  test('keeps the first selectors when a new holder session attaches again', async () => {
    await connectAttached();
    const instance = pod.instance('ios_1');
    attach('ios_1', { selectors: ['localhost:4000'] });
    await waitFor(() => backend.of('attached').length === 2);
    expect(instance.upgrades).toBe(1);

    instance.live!.socket.close();
    await waitFor(() => backend.of('attached').length === 3, 6_000);
    expect(instance.starts).toEqual([
      expect.objectContaining({ selectors: ['localhost:3000'] }),
      expect.objectContaining({ selectors: ['localhost:3000'] }),
    ]);
  });

  test('waits for a fresh token instead of dialing with an expired one', async () => {
    connect();
    await activate();
    attach('ios_1', { expiresInSeconds: 1 });
    await waitFor(() => backend.of('attachFailed').length === 1);
    expect(backend.of('attachFailed')[0]).toMatchObject({ code: 'token_expired', terminal: false });
    expect(pod.instance('ios_1').upgrades).toBe(0);

    refresh('ios_1', 'tok-fresh');
    await waitFor(() => backend.of('attached').length === 1, 6_000);
    expect(pod.instance('ios_1').authorizations).toEqual(['Bearer tok-fresh']);
  });

  test('ignores a token for an instance it gave up on', async () => {
    connect();
    await activate();
    attach('android_1', { platform: 'android', selectors: [] });
    await waitFor(() => attachFailed('android_1') !== undefined);
    refresh('android_1', 'tok-2');
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(pod.instance('android_1').upgrades).toBe(0);
    expect(backend.of('attachFailed')).toHaveLength(1);
  });

  test('gives up on selectors it cannot use', async () => {
    connect();
    await activate();
    attach('android_1', { platform: 'android', selectors: [] });
    await waitFor(() => attachFailed('android_1') !== undefined);

    expect(attachFailed('android_1')).toMatchObject({ code: 'invalid_selectors', terminal: true });
    expect(pod.instance('android_1').upgrades).toBe(0);
  });

  test('warns once a day while its token expires within two weeks', async () => {
    connect();
    await waitFor(() => backend.of('hello').length === 1);
    const soon = new Date(Date.now() + 3 * 24 * 60 * 60_000).toISOString();
    backend.send({
      type: 'active',
      sessionId: 'session-1',
      leaseSeconds: 30,
      name: 'staging',
      tokenExpiresAt: soon,
    });
    backend.send({
      type: 'active',
      sessionId: 'session-1',
      leaseSeconds: 30,
      name: 'staging',
      tokenExpiresAt: soon,
    });
    await waitFor(() => events.some((event) => event.type === 'tokenExpiring'));
    await new Promise((resolve) => setTimeout(resolve, 100));

    expect(events.filter((event) => event.type === 'tokenExpiring')).toEqual([
      { type: 'tokenExpiring', expiresAt: soon },
    ]);
  });

  test('close says bye, closes normally, and closes instance tunnels', async () => {
    const { closed, close } = connect();
    await activate();
    attach('ios_1');
    await waitFor(() => backend.of('attached').length === 1);

    await close();
    await expect(closed).resolves.toBeUndefined();
    expect(backend.of('bye')).toEqual([{ type: 'bye' }]);
    await waitFor(() => backend.closeCodes.length === 1 && pod.instance('ios_1').closedTunnels.length === 1);
    expect(backend.closeCodes).toEqual([1000]);
  });
});
