import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import {
  AppleRelayError,
  startAppleIDLogin,
  type AppleIDLoginResult,
  type AppleRelayResponse,
  type AppleRelayWebSocketClient,
} from '@limrun/apple-auth';

// An Apple sign-in lives in a background process that keeps the relay WebSocket open, so the
// next lim ios apple commands reuse it instead of asking for the password and code again.
// Nothing is written to disk except the Unix socket the commands connect to: the Apple session
// cookies stay on the relay, and the password and code only pass through memory.

/** How long later commands can reuse a sign-in. Counted from sign-in, not from the last command. */
export const APPLE_SESSION_TTL_MS = 15 * 60 * 1000;
/** After the session expires, a command still using it gets this long to finish. */
const EXPIRY_GRACE_MS = 5 * 60 * 1000;
/** How often the daemon checks that the relay WebSocket is still open. */
const RELAY_CHECK_INTERVAL_MS = 5 * 1000;

/** macOS rejects Unix socket paths longer than 104 bytes; Linux allows 108. */
const MAX_SOCKET_PATH = 100;
const SOCKET_NAME_LENGTH = '/0123456789ab.sock'.length;

/**
 * A per-user folder in the temp directory, which the OS clears, so no session outlives a reboot.
 * Falls back to /tmp when $TMPDIR would make the socket path too long.
 */
function sessionsDir(): string {
  const name = `lim-apple-${process.getuid?.() ?? os.userInfo().username}`;
  const dir = path.join(os.tmpdir(), name);
  return dir.length + SOCKET_NAME_LENGTH <= MAX_SOCKET_PATH ? dir : path.join('/tmp', name);
}

/** One socket per registry, so staging and production sign-ins don't mix. */
export function appleSessionSocketPath(registryEndpoint: string, dir = sessionsDir()): string {
  const key = crypto.createHash('sha256').update(registryEndpoint).digest('hex').slice(0, 12);
  return path.join(dir, `${key}.sock`);
}

/** /tmp is shared, so only trust a folder this user owns and nobody else can enter. */
function isPrivateDir(dir: string): boolean {
  try {
    const stats = fs.lstatSync(dir);
    return (
      stats.isDirectory() &&
      (stats.mode & 0o077) === 0 &&
      (process.getuid === undefined || stats.uid === process.getuid())
    );
  } catch {
    return false;
  }
}

export interface AppleSessionStatus {
  account: string;
  expiresAt: number;
}

type SessionRequest =
  | { id: number; op: 'status' }
  | { id: number; op: 'request'; type: string; payload?: unknown }
  | { id: number; op: 'end' };

/** A request before the connection numbers it. */
type SessionCall =
  SessionRequest extends infer R ?
    R extends unknown ?
      Omit<R, 'id'>
    : never
  : never;

type SessionResponse =
  | { id: number; ok: true; result?: unknown }
  | { id: number; ok: false; error: string; relaySessionId?: string };

function errorFields(error: unknown): { error: string; relaySessionId?: string } {
  return {
    error: error instanceof Error ? error.message : String(error),
    ...(error instanceof AppleRelayError && error.relaySessionId ?
      { relaySessionId: error.relaySessionId }
    : {}),
  };
}

function onLines(socket: net.Socket, handle: (line: string) => void): void {
  let buffer = '';
  socket.setEncoding('utf8');
  socket.on('data', (chunk: string) => {
    buffer += chunk;
    let index: number;
    while ((index = buffer.indexOf('\n')) !== -1) {
      const line = buffer.slice(0, index);
      buffer = buffer.slice(index + 1);
      if (line.trim()) handle(line);
    }
  });
}

// ---------- Client side: a command using a running session ----------

/** A command's connection to the Apple session daemon. */
export class AppleSessionConnection {
  private nextId = 1;
  private readonly pending = new Map<
    number,
    { resolve: (value: unknown) => void; reject: (error: Error) => void }
  >();
  private ended?: Error;

  constructor(private readonly socket: net.Socket) {
    onLines(socket, (line) => {
      let response: SessionResponse;
      try {
        response = JSON.parse(line);
      } catch {
        return;
      }
      const waiter = this.pending.get(response.id);
      if (!waiter) return;
      this.pending.delete(response.id);
      if (response.ok) waiter.resolve(response.result);
      else waiter.reject(new AppleRelayError(response.error, response.relaySessionId));
    });
    socket.on('error', () => this.fail());
    socket.on('close', () => this.fail());
  }

  private fail(): void {
    this.ended ??= new AppleRelayError('The Apple session ended. Run the command again to sign in.');
    for (const waiter of this.pending.values()) waiter.reject(this.ended);
    this.pending.clear();
  }

  private call<T>(request: SessionCall): Promise<T> {
    if (this.ended) return Promise.reject(this.ended);
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (value: unknown) => void, reject });
      this.socket.write(JSON.stringify({ ...request, id }) + '\n');
    });
  }

  status(): Promise<AppleSessionStatus> {
    return this.call({ op: 'status' });
  }

  /** Signs out: the daemon closes the relay and exits. */
  end(): Promise<void> {
    return this.call({ op: 'end' });
  }

  /** Stands in for the relay client; the @limrun/apple-auth helpers only call request(). */
  get relay(): AppleRelayWebSocketClient {
    const relay = {
      request: <T>(type: string, payload?: unknown) =>
        this.call<AppleRelayResponse<T>>({ op: 'request', type, payload }),
      connect: async () => {},
      close: () => this.close(),
      relaySessionId: undefined,
    };
    return relay as unknown as AppleRelayWebSocketClient;
  }

  close(): void {
    this.socket.end();
  }
}

/** Connects to the session daemon at socketPath, or returns undefined when none is running. */
export async function connectAppleSession(socketPath: string): Promise<AppleSessionConnection | undefined> {
  if (!isPrivateDir(path.dirname(socketPath))) return undefined;
  const socket = await new Promise<net.Socket | undefined>((resolve) => {
    const socket = net.createConnection(socketPath);
    socket.once('connect', () => {
      socket.removeAllListeners('error');
      resolve(socket);
    });
    socket.once('error', () => resolve(undefined));
  });
  return socket && new AppleSessionConnection(socket);
}

// ---------- Daemon side: holding the relay ----------

/** The relay client keeps its WebSocket private; a closed WebSocket means the session is gone. */
function relayIsOpen(relay: unknown): boolean {
  const socket = (relay as { socket?: { readyState?: number; OPEN?: number } }).socket;
  if (!socket || socket.readyState === undefined) return true;
  return socket.readyState === (socket.OPEN ?? 1);
}

function ensurePrivateDir(dir: string): void {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (!isPrivateDir(dir))
    throw new Error(`${dir} is not a private folder of this user. Remove it and sign in again.`);
}

export interface ServeAppleSessionOptions {
  relay: Pick<AppleRelayWebSocketClient, 'request' | 'close'>;
  account: string;
  socketPath: string;
  ttlMs?: number;
  graceMs?: number;
  relayCheckIntervalMs?: number;
  /** Called once the session has ended and the socket is gone. */
  onEnd: () => void;
}

/**
 * Serves relay requests on a Unix socket until the session expires, the relay closes or a
 * command ends it. A running session for the same registry is ended first, so the newest
 * sign-in wins.
 */
export async function serveAppleSession(options: ServeAppleSessionOptions): Promise<{ expiresAt: number }> {
  const { relay, account, socketPath } = options;
  const ttlMs = options.ttlMs ?? APPLE_SESSION_TTL_MS;
  const graceMs = options.graceMs ?? EXPIRY_GRACE_MS;
  ensurePrivateDir(path.dirname(socketPath));

  const previous = await connectAppleSession(socketPath);
  if (previous) {
    await previous.end().catch(() => {});
    previous.close();
  }
  try {
    fs.unlinkSync(socketPath);
  } catch {}

  const connections = new Set<net.Socket>();
  let listening = true;
  let ended = false;
  let socketInode: number | undefined;
  const timers: NodeJS.Timeout[] = [];

  const server = net.createServer((socket) => {
    connections.add(socket);
    socket.on('close', () => {
      connections.delete(socket);
      if (!listening && connections.size === 0) end();
    });
    socket.on('error', () => {});
    const reply = (response: SessionResponse, then?: () => void) => {
      if (socket.destroyed) return then?.();
      socket.write(JSON.stringify(response) + '\n', () => then?.());
    };
    onLines(socket, (line) => {
      let request: SessionRequest;
      try {
        request = JSON.parse(line);
      } catch {
        return;
      }
      if (request.op === 'end') {
        // Free the socket before answering, so a new sign-in can take it right away.
        stopListening();
        reply({ id: request.id, ok: true }, end);
        return;
      }
      void handle(request).then(
        (result) => reply({ id: request.id, ok: true, result }),
        (error) => reply({ id: request.id, ok: false, ...errorFields(error) }),
      );
    });
  });

  async function handle(request: Exclude<SessionRequest, { op: 'end' }>): Promise<unknown> {
    switch (request.op) {
      case 'status':
        return { account, expiresAt } satisfies AppleSessionStatus;
      case 'request':
        return relay.request(request.type, request.payload);
      default:
        throw new Error('Unknown Apple session request.');
    }
  }

  function removeSocket(): void {
    // Another sign-in may have replaced the socket; leave its file alone.
    try {
      if (fs.statSync(socketPath).ino === socketInode) fs.unlinkSync(socketPath);
    } catch {}
  }

  function stopListening(): void {
    if (!listening) return;
    listening = false;
    removeSocket();
    server.close();
  }

  function end(): void {
    if (ended) return;
    ended = true;
    stopListening();
    for (const timer of timers) clearTimeout(timer);
    for (const socket of connections) socket.destroy();
    try {
      relay.close();
    } catch {}
    options.onEnd();
  }

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(socketPath, () => {
      server.removeListener('error', reject);
      resolve();
    });
  });
  fs.chmodSync(socketPath, 0o600);
  socketInode = fs.statSync(socketPath).ino;

  const expiresAt = Date.now() + ttlMs;
  timers.push(
    setTimeout(() => {
      stopListening();
      if (connections.size === 0) end();
      else timers.push(setTimeout(end, graceMs));
    }, ttlMs),
    setInterval(() => {
      if (!relayIsOpen(relay)) end();
    }, options.relayCheckIntervalMs ?? RELAY_CHECK_INTERVAL_MS),
  );
  return { expiresAt };
}

// ---------- Sign-in: the command hands the credentials to a new daemon ----------

type ToDaemon =
  | {
      type: 'login';
      registryApiUrl: string;
      token: string;
      account: string;
      password: string;
      socketPath: string;
    }
  | { type: 'code'; code: string };

type FromDaemon =
  | { type: 'code' }
  | { type: 'ready'; expiresAt: number }
  | { type: 'error'; error: string; relaySessionId?: string };

/** The part of a child process the sign-in uses; tests pass a fake. */
export interface DaemonProcess {
  send(message: ToDaemon): boolean;
  on(event: 'message', listener: (message: FromDaemon) => void): unknown;
  on(event: 'exit', listener: () => void): unknown;
  on(event: 'error', listener: (error: Error) => void): unknown;
  removeAllListeners(): unknown;
  disconnect(): void;
  unref(): void;
  kill(): boolean;
  readonly connected: boolean;
}

function spawnDaemon(): DaemonProcess {
  // The IPC channel carries the password and code; stdio is closed so nothing is logged.
  return spawn(process.execPath, [path.join(__dirname, 'apple-session-daemon.js')], {
    detached: true,
    stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
  }) as unknown as DaemonProcess;
}

export interface AppleSignInInput {
  registryApiUrl: string;
  token: string;
  account: string;
  password: string;
  socketPath: string;
  verificationCode: () => Promise<string>;
}

/** Signs in inside a new session daemon and resolves once it serves requests on socketPath. */
export async function signInAppleSession(
  input: AppleSignInInput,
  start: () => DaemonProcess = spawnDaemon,
): Promise<{ expiresAt: number }> {
  const child = start();
  try {
    return await new Promise<{ expiresAt: number }>((resolve, reject) => {
      child.on('message', (message) => {
        if (message.type === 'ready') resolve({ expiresAt: message.expiresAt });
        else if (message.type === 'error') reject(new AppleRelayError(message.error, message.relaySessionId));
        else if (message.type === 'code')
          input.verificationCode().then((code) => child.send({ type: 'code', code }), reject);
      });
      child.on('exit', () => reject(new Error('Apple sign-in stopped unexpectedly.')));
      child.on('error', reject);
      child.send({
        type: 'login',
        registryApiUrl: input.registryApiUrl,
        token: input.token,
        account: input.account,
        password: input.password,
        socketPath: input.socketPath,
      });
    });
  } catch (error) {
    child.kill();
    throw error;
  } finally {
    child.removeAllListeners();
    if (child.connected) child.disconnect();
    child.unref();
  }
}

export interface DaemonChannel {
  send(message: FromDaemon, callback?: () => void): void;
  on(event: 'message', listener: (message: ToDaemon) => void): unknown;
  on(event: 'disconnect', listener: () => void): unknown;
}

/** The daemon's side of the sign-in. Exits through exit() when sign-in fails or the session ends. */
export function runAppleSessionDaemon(
  channel: DaemonChannel,
  exit: (code: number) => void,
  login: typeof startAppleIDLogin = startAppleIDLogin,
  serve: typeof serveAppleSession = serveAppleSession,
): void {
  let session: AppleIDLoginResult | undefined;
  let account = '';
  let socketPath = '';
  let serving = false;
  const fail = (error: unknown) => {
    session?.relay.close();
    channel.send({ type: 'error', ...errorFields(error) }, () => exit(1));
  };
  // The command that started the sign-in went away before it finished.
  channel.on('disconnect', () => {
    if (serving) return;
    session?.relay.close();
    exit(1);
  });
  channel.on('message', (message) => {
    void (async () => {
      if (message.type === 'login') {
        if (session) throw new Error('Apple sign-in already started.');
        ({ account, socketPath } = message);
        session = await login({
          registryApiUrl: message.registryApiUrl,
          token: message.token,
          accountName: message.account,
          password: message.password,
        });
        if (session.requiresTwoFactor) {
          channel.send({ type: 'code' });
          return;
        }
      } else if (message.type === 'code') {
        if (!session) throw new Error('Apple sign-in has not started.');
        await session.finishTwoFactor(message.code);
      } else {
        return;
      }
      const finalized = await session.finalize();
      if (finalized.status < 200 || finalized.status >= 300)
        throw new Error('Apple could not finalize the sign-in.');
      const { expiresAt } = await serve({ relay: session.relay, account, socketPath, onEnd: () => exit(0) });
      serving = true;
      channel.send({ type: 'ready', expiresAt });
    })().catch(fail);
  });
}

// Entry point when spawned by signInAppleSession.
if (require.main === module) {
  runAppleSessionDaemon(process as unknown as DaemonChannel, (code) => process.exit(code));
}
