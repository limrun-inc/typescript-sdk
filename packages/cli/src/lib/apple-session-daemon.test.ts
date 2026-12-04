import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AppleRelayError } from '@limrun/apple-auth';
import {
  appleSessionSocketPath,
  connectAppleSession,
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
  socketPath = appleSessionSocketPath('https://registry.example.test', path.join(dir, 'apple'));
});
afterEach(async () => {
  // End any session a test left running so its timers don't hold Jest open.
  const session = await connectAppleSession(socketPath);
  await session?.end().catch(() => {});
  session?.close();
  ended.length = 0;
  fs.rmSync(dir, { recursive: true, force: true });
});

test('the socket lives in a per-user temp folder and stays short enough for macOS', () => {
  const socket = appleSessionSocketPath('https://a.test');
  expect(socket).not.toBe(appleSessionSocketPath('https://b.test'));
  expect(path.basename(socket)).toMatch(/^[0-9a-f]{12}\.sock$/);
  expect(path.basename(path.dirname(socket))).toBe(`lim-apple-${process.getuid!()}`);
  expect([os.tmpdir(), '/tmp']).toContain(path.dirname(path.dirname(socket)));
  expect(socket.length).toBeLessThanOrEqual(100);
});

test('refuses a session folder other users can reach', async () => {
  fs.mkdirSync(path.dirname(socketPath), { mode: 0o755 });
  fs.chmodSync(path.dirname(socketPath), 0o755);
  await expect(serve()).rejects.toThrow('not a private folder');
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
    { registryApiUrl: 'r', token: 't', account: 'a', password: 'p', socketPath: 's', verificationCode },
    () => child,
  );
  expect(child.sent).toEqual([
    { type: 'login', registryApiUrl: 'r', token: 't', account: 'a', password: 'p', socketPath: 's' },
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
      socketPath: 's',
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
    expect.objectContaining({ relay, account: 'user@example.com', socketPath }),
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
  });
  await waitFor(() => exit.mock.calls.length === 1);
  expect(sent).toEqual([{ type: 'error', error: 'Apple SRP complete failed', relaySessionId: 'relay-9' }]);
  expect(exit).toHaveBeenCalledWith(1);
});
