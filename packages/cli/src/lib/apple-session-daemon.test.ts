import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AppleRelayError } from '@limrun/apple-auth';
import {
  appleSessionAddress,
  connectAppleSession,
  prepareAppleSessionAddress,
  runAppleSessionDaemon,
  serveAppleSession,
  signInAppleSession,
  type DaemonChannel,
  type DaemonProcess,
} from './apple-session-daemon';

let dir: string;
let socketPath: string;
const ended: jest.Mock[] = [];

function fakeRelay() {
  return {
    request: jest.fn(async (type: string, payload?: unknown) => ({
      status: 200,
      statusText: 'OK',
      body: { type, payload },
    })),
    close: jest.fn(),
    socket: { readyState: 1, OPEN: 1 },
  };
}

async function serve(options: Partial<Parameters<typeof serveAppleSession>[0]> = {}) {
  const onEnd = jest.fn();
  ended.push(onEnd);
  const relay = fakeRelay();
  const result = await serveAppleSession({
    relay: relay as never,
    account: 'user@example.com',
    socketPath,
    onEnd,
    ...options,
  });
  return { relay, onEnd, ...result };
}

const waitFor = async (check: () => boolean) => {
  for (let i = 0; i < 200 && !check(); i++) await new Promise((resolve) => setTimeout(resolve, 10));
  expect(check()).toBe(true);
};

beforeEach(() => {
  // Unix socket paths are short; the default macOS tmpdir leaves enough room for this one.
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'las-'));
  socketPath = appleSessionAddress('https://registry.example.test', { dir: path.join(dir, 'apple') }).listen;
});
afterEach(async () => {
  // End any session a test left running so its timers don't hold Jest open.
  const session = await connectAppleSession(socketPath);
  await session?.end().catch(() => {});
  session?.close();
  ended.length = 0;
  fs.rmSync(dir, { recursive: true, force: true });
});

test('on macOS and Linux the socket path depends only on the user, not the shell environment', () => {
  const env = { ...process.env };
  const before = appleSessionAddress('https://a.test');
  try {
    // Agent shells often run with their own TMPDIR and without XDG_RUNTIME_DIR.
    process.env.TMPDIR = path.join(dir, 'agent-tmp');
    process.env.XDG_RUNTIME_DIR = path.join(dir, 'run');
    expect(appleSessionAddress('https://a.test')).toEqual(before);
  } finally {
    process.env = env;
  }
  expect(before.running.at(-1)).toBe(`/tmp/lim-apple-${os.userInfo().uid}/${path.basename(before.listen)}`);
  expect(path.basename(before.listen)).toMatch(/^[0-9a-f]{12}\.sock$/);
  expect(before.listen).not.toBe(appleSessionAddress('https://b.test').listen);
  for (const endpoint of before.running) expect(endpoint.length).toBeLessThan(104);
});

test('prefers the private folder of the user and falls back to /tmp', () => {
  const base = path.join(dir, 'private');
  fs.mkdirSync(base, { mode: 0o700 });
  const address = appleSessionAddress('https://a.test', { platform: 'linux', privateBase: base });
  expect(address.listen).toBe(path.join(base, 'lim-apple', path.basename(address.listen)));
  expect(address.running).toEqual([
    address.listen,
    `/tmp/lim-apple-${os.userInfo().uid}/${path.basename(address.listen)}`,
  ]);
  const fallback = appleSessionAddress('https://a.test', { platform: 'linux', privateBase: null });
  expect(fallback.running).toEqual([address.running[1]]);
});

test('a socket folder others can open fails before sign-in', () => {
  const taken = path.join(dir, 'taken');
  fs.mkdirSync(taken, { mode: 0o777 });
  fs.chmodSync(taken, 0o777);
  const address = { listen: path.join(taken, 'a.sock'), running: [path.join(taken, 'a.sock')] };
  expect(() => prepareAppleSessionAddress(address)).toThrow('belongs to another user or others can open it');
  const fresh = path.join(dir, 'fresh', 'a.sock');
  prepareAppleSessionAddress({ listen: fresh, running: [fresh] });
  expect(fs.statSync(path.dirname(fresh)).mode & 0o777).toBe(0o700);
});

test('on Windows the pipe name is per user and registry, and rotates', () => {
  const at = (now: number, options: { windowsSecret?: string; endpoint?: string } = {}) =>
    appleSessionAddress(options.endpoint ?? 'https://a.test', {
      platform: 'win32',
      windowsSecret: options.windowsSecret ?? 'secret',
      now,
    });
  const start = 1_000 * 5 * 60 * 1000;
  const address = at(start);
  expect(address.listen).toMatch(/^\\\\\.\\pipe\\lim-apple-[0-9a-f]{32}$/);
  expect(address.running[0]).toBe(address.listen);
  expect(at(start + 60_000).listen).toBe(address.listen);
  expect(at(start, { endpoint: 'https://b.test' }).listen).not.toBe(address.listen);
  expect(at(start, { windowsSecret: 'other user' }).listen).not.toBe(address.listen);
  // The name changes every 5 minutes, and a session started just under 15 minutes ago is still found.
  expect(at(start + 5 * 60_000).listen).not.toBe(address.listen);
  const signedIn = start + 5 * 60_000 - 1;
  expect(at(signedIn + 15 * 60_000 - 1).running).toContain(at(signedIn).listen);
});

test('refuses a session folder other users can reach', async () => {
  fs.mkdirSync(path.dirname(socketPath), { mode: 0o755 });
  fs.chmodSync(path.dirname(socketPath), 0o755);
  await expect(serve()).rejects.toThrow('others can open it');
  expect(await connectAppleSession(socketPath)).toBeUndefined();
});

test('relays requests from later commands and keeps only the socket private on disk', async () => {
  const { relay, expiresAt } = await serve();
  expect(fs.statSync(path.dirname(socketPath)).mode & 0o777).toBe(0o700);
  expect(fs.statSync(socketPath).mode & 0o777).toBe(0o600);
  expect(fs.readdirSync(path.dirname(socketPath))).toEqual([path.basename(socketPath)]);

  for (let i = 0; i < 2; i++) {
    const session = (await connectAppleSession(socketPath))!;
    expect(await session.status()).toEqual({ account: 'user@example.com', expiresAt });
    const response = await session.relay.request('provisioning', { n: i });
    expect(response.body).toEqual({ type: 'provisioning', payload: { n: i } });
    session.close();
  }
  expect(relay.request).toHaveBeenCalledTimes(2);
  expect(relay.close).not.toHaveBeenCalled();
});

test('passes relay errors through with their support reference', async () => {
  const { relay } = await serve();
  relay.request.mockRejectedValueOnce(new AppleRelayError('Apple said no', 'relay-123'));
  const session = (await connectAppleSession(socketPath))!;
  const error = await session.relay.request('appstoreconnect').catch((error) => error);
  expect(error).toBeInstanceOf(AppleRelayError);
  expect(error).toMatchObject({ message: 'Apple said no', relaySessionId: 'relay-123' });
  session.close();
});

test('returns undefined when no session is running', async () => {
  expect(await connectAppleSession(socketPath)).toBeUndefined();
});

test('connects to whichever endpoint has a session', async () => {
  await serve();
  const session = (await connectAppleSession([path.join(dir, 'apple', 'missing.sock'), socketPath]))!;
  expect((await session.status()).account).toBe('user@example.com');
  session.close();
});

test('expires after the TTL, letting a running command finish first', async () => {
  const { relay, onEnd } = await serve({ ttlMs: 100, graceMs: 10_000 });
  const running = (await connectAppleSession(socketPath))!;
  await waitFor(() => !fs.existsSync(socketPath));
  expect(await connectAppleSession(socketPath)).toBeUndefined();
  // The command that was already connected can still use the relay.
  expect((await running.relay.request('provisioning')).status).toBe(200);
  expect(onEnd).not.toHaveBeenCalled();
  running.close();
  await waitFor(() => onEnd.mock.calls.length === 1);
  expect(relay.close).toHaveBeenCalled();
});

test('keeps an idle relay open and ends when Apple drops the session', async () => {
  const keepAlive = jest.fn(async () => true);
  const { relay, onEnd } = await serve({ keepAlive, keepAliveIdleMs: 50, relayCheckIntervalMs: 10 });
  await waitFor(() => keepAlive.mock.calls.length >= 2);
  expect(onEnd).not.toHaveBeenCalled();
  // Commands count as traffic, so a busy session sends no keepalive.
  const session = (await connectAppleSession(socketPath))!;
  keepAlive.mockClear();
  for (let i = 0; i < 6; i++) {
    await session.relay.request('provisioning');
    await new Promise((resolve) => setTimeout(resolve, 15));
  }
  expect(keepAlive).not.toHaveBeenCalled();
  session.close();
  keepAlive.mockResolvedValue(false);
  await waitFor(() => onEnd.mock.calls.length === 1);
  expect(relay.close).toHaveBeenCalled();
  expect(fs.existsSync(socketPath)).toBe(false);
});

test('sends no keepalive while a request is in flight', async () => {
  const keepAlive = jest.fn(async () => true);
  const { relay } = await serve({ keepAlive, keepAliveIdleMs: 20, relayCheckIntervalMs: 5 });
  let finish!: () => void;
  relay.request.mockImplementationOnce(
    () =>
      new Promise(
        (resolve) =>
          (finish = () =>
            resolve({ status: 200, statusText: 'OK', body: { type: 'provisioning', payload: undefined } })),
      ),
  );
  const session = (await connectAppleSession(socketPath))!;
  const pending = session.relay.request('provisioning');
  await waitFor(() => relay.request.mock.calls.length === 1);
  keepAlive.mockClear();
  await new Promise((resolve) => setTimeout(resolve, 100));
  expect(keepAlive).not.toHaveBeenCalled();
  finish();
  await pending;
  session.close();
  await waitFor(() => keepAlive.mock.calls.length >= 1);
});

test('ends when a keepalive fails', async () => {
  const keepAlive = jest.fn(async () => {
    throw new AppleRelayError('Apple relay WebSocket closed');
  });
  const { onEnd } = await serve({ keepAlive, keepAliveIdleMs: 20, relayCheckIntervalMs: 10 });
  await waitFor(() => onEnd.mock.calls.length === 1);
});

test('ends when the relay WebSocket closes', async () => {
  const { relay, onEnd } = await serve({ relayCheckIntervalMs: 20 });
  relay.socket.readyState = 3;
  await waitFor(() => onEnd.mock.calls.length === 1);
  expect(fs.existsSync(socketPath)).toBe(false);
});

test('a new sign-in replaces the running session', async () => {
  const first = await serve();
  const second = await serve({ account: 'other@example.com' });
  expect(first.onEnd).toHaveBeenCalled();
  expect(first.relay.close).toHaveBeenCalled();
  expect(second.onEnd).not.toHaveBeenCalled();
  const session = (await connectAppleSession(socketPath))!;
  expect((await session.status()).account).toBe('other@example.com');
  session.close();
});

test('a sign-in on a new endpoint ends the session on the old one', async () => {
  const oldPath = path.join(dir, 'apple', 'old.sock');
  const first = await serve({ socketPath: oldPath });
  const second = await serve({ replace: [socketPath, oldPath] });
  expect(first.onEnd).toHaveBeenCalled();
  expect(fs.existsSync(oldPath)).toBe(false);
  expect(second.onEnd).not.toHaveBeenCalled();
});

test('end signs out and frees the socket', async () => {
  const { relay, onEnd } = await serve();
  const session = (await connectAppleSession(socketPath))!;
  await session.end();
  expect(fs.existsSync(socketPath)).toBe(false);
  await waitFor(() => onEnd.mock.calls.length === 1);
  expect(relay.close).toHaveBeenCalled();
  await expect(session.relay.request('provisioning')).rejects.toThrow('Apple session ended');
});

class FakeChild extends EventEmitter implements DaemonProcess {
  connected = true;
  sent: unknown[] = [];
  send = jest.fn((message) => {
    this.sent.push(message);
    return true;
  });
  disconnect = jest.fn(() => {
    this.connected = false;
  });
  unref = jest.fn();
  kill = jest.fn(() => true);
}

test('signs in through the child, sending the code only when Apple asks for it', async () => {
  const child = new FakeChild();
  const verificationCode = jest.fn(async () => '123456');
  const signedIn = signInAppleSession(
    {
      registryApiUrl: 'r',
      token: 't',
      account: 'a',
      password: 'p',
      address: { listen: 's', running: ['s', 'old'] },
      verificationCode,
    },
    () => child,
  );
  expect(child.sent).toEqual([
    {
      type: 'login',
      registryApiUrl: 'r',
      token: 't',
      account: 'a',
      password: 'p',
      socketPath: 's',
      replace: ['s', 'old'],
    },
  ]);
  child.emit('message', { type: 'code' });
  await waitFor(() => child.sent.length === 2);
  expect(child.sent[1]).toEqual({ type: 'code', code: '123456' });
  child.emit('message', { type: 'ready', expiresAt: 42 });
  await expect(signedIn).resolves.toEqual({ expiresAt: 42 });
  // The daemon keeps running on its own.
  expect(child.disconnect).toHaveBeenCalled();
  expect(child.unref).toHaveBeenCalled();
  expect(child.kill).not.toHaveBeenCalled();
});

test('stops the child when sign-in fails', async () => {
  const child = new FakeChild();
  const signedIn = signInAppleSession(
    {
      registryApiUrl: 'r',
      token: 't',
      account: 'a',
      password: 'p',
      address: { listen: 's', running: ['s'] },
      verificationCode: jest.fn(),
    },
    () => child,
  );
  child.emit('message', { type: 'error', error: 'Apple SRP init failed', relaySessionId: 'relay-1' });
  await expect(signedIn).rejects.toMatchObject({
    message: 'Apple SRP init failed',
    relaySessionId: 'relay-1',
  });
  expect(child.kill).toHaveBeenCalled();
});

function fakeChannel() {
  const events = new EventEmitter();
  const sent: unknown[] = [];
  const channel: DaemonChannel = {
    send: (message, callback) => {
      sent.push(message);
      callback?.();
    },
    on: (event: string, listener: (...args: any[]) => void) => events.on(event, listener),
  };
  return { channel, sent, events };
}

test('the daemon signs in, then serves the session', async () => {
  const { channel, sent, events } = fakeChannel();
  const relay = fakeRelay();
  const finishTwoFactor = jest.fn();
  const login = jest.fn(async () => ({
    relay,
    requiresTwoFactor: true,
    finishTwoFactor,
    finalize: async () => ({ status: 200 }),
  }));
  const serve = jest.fn(async () => ({ expiresAt: 42 }));
  const exit = jest.fn();
  runAppleSessionDaemon(channel, exit, login as any, serve as any);
  events.emit('message', {
    type: 'login',
    registryApiUrl: 'r',
    token: 't',
    account: 'user@example.com',
    password: 'p',
    socketPath,
    replace: ['old'],
  });
  await waitFor(() => sent.length === 1);
  expect(sent[0]).toEqual({ type: 'code' });
  expect(login).toHaveBeenCalledWith({
    registryApiUrl: 'r',
    token: 't',
    accountName: 'user@example.com',
    password: 'p',
  });
  events.emit('message', { type: 'code', code: '123456' });
  await waitFor(() => sent.length === 2);
  expect(finishTwoFactor).toHaveBeenCalledWith('123456');
  expect(serve).toHaveBeenCalledWith(
    expect.objectContaining({ relay, account: 'user@example.com', socketPath, replace: ['old'] }),
  );
  expect(sent[1]).toEqual({ type: 'ready', expiresAt: 42 });
  // The command disconnecting after sign-in leaves the daemon running.
  events.emit('disconnect');
  expect(exit).not.toHaveBeenCalled();
});

test('the daemon exits when the command leaves before sign-in finishes', async () => {
  const { channel, events } = fakeChannel();
  const relay = fakeRelay();
  const login = jest.fn(async () => ({ relay, requiresTwoFactor: true }));
  const exit = jest.fn();
  runAppleSessionDaemon(channel, exit, login as any, jest.fn() as any);
  events.emit('message', {
    type: 'login',
    registryApiUrl: 'r',
    token: 't',
    account: 'a',
    password: 'p',
    socketPath,
    replace: ['old'],
  });
  await waitFor(() => login.mock.calls.length === 1);
  await new Promise((resolve) => setImmediate(resolve));
  events.emit('disconnect');
  expect(relay.close).toHaveBeenCalled();
  expect(exit).toHaveBeenCalledWith(1);
});

test('the daemon reports a failed sign-in and exits', async () => {
  const { channel, sent, events } = fakeChannel();
  const exit = jest.fn();
  const login = jest.fn(async () => {
    throw new AppleRelayError('Apple SRP complete failed', 'relay-9');
  });
  runAppleSessionDaemon(channel, exit, login as any, jest.fn() as any);
  events.emit('message', {
    type: 'login',
    registryApiUrl: 'r',
    token: 't',
    account: 'a',
    password: 'p',
    socketPath,
    replace: ['old'],
  });
  await waitFor(() => exit.mock.calls.length === 1);
  expect(sent).toEqual([{ type: 'error', error: 'Apple SRP complete failed', relaySessionId: 'relay-9' }]);
  expect(exit).toHaveBeenCalledWith(1);
});
