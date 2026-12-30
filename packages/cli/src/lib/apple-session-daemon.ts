import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import {
  AppleRelayError,
  fetchAppleAccountSession,
  startAppleIDLogin,
  type AppleIDLoginResult,
  type AppleRelayResponse,
  type AppleRelayWebSocketClient,
} from '@limrun/apple-auth';

// An Apple sign-in lives in a background process that keeps the relay WebSocket open, so the
// next lim ios apple commands reuse it instead of asking for the password and code again.
// Nothing is written except the endpoint the commands connect to (a Unix socket in a private
// folder, or a named pipe on Windows): the Apple session cookies stay on the relay, and the
// password and code only pass through memory.

/** How long later commands can reuse a sign-in. Counted from sign-in, not from the last command. */
export const APPLE_SESSION_TTL_MS = 15 * 60 * 1000;
/** After the session expires, a command still using it gets this long to finish. */
const EXPIRY_GRACE_MS = 5 * 60 * 1000;
/** How often the daemon checks that the relay WebSocket is still open. */
const RELAY_CHECK_INTERVAL_MS = 5 * 1000;
/**
 * Proxies in front of the relay close a WebSocket after about 100 idle seconds, so an idle
 * session sends a small Apple request after this long without traffic.
 */
const KEEPALIVE_IDLE_MS = 60 * 1000;

const PIPE_PREFIX = '\\\\.\\pipe\\';
/** How often a Windows session's pipe name changes. */
const PIPE_ROTATION_MS = 5 * 60 * 1000;

const isPipe = (endpoint: string) => endpoint.startsWith(PIPE_PREFIX);

/** Where one registry's session listens, and where commands look for a running one. */
export interface AppleSessionAddress {
  /** Where a new sign-in listens. */
  listen: string;
  /** Where a running session may be listening, newest first. */
  running: string[];
}

export interface AppleSessionAddressOptions {
  platform?: NodeJS.Platform;
  /** Overrides the folder for the Unix socket. */
  dir?: string;
  /** Overrides the user's private base folder; null means there is none. */
  privateBase?: string | null;
  now?: number;
  /** Overrides the per-user value Windows pipe names are derived from. */
  windowsSecret?: string;
}

/**
 * One endpoint per registry, so staging and production sign-ins don't mix. The endpoint depends
 * only on the OS user, never on the shell's environment, so an agent's shell finds the session a
 * person started in another shell even when its TMPDIR or XDG_RUNTIME_DIR differ.
 */
export function appleSessionAddress(
  registryEndpoint: string,
  options: AppleSessionAddressOptions = {},
): AppleSessionAddress {
  const platform = options.platform ?? process.platform;
  if (platform === 'win32') {
    const secret = options.windowsSecret ?? windowsUserSecret();
    const bucket = Math.floor((options.now ?? Date.now()) / PIPE_ROTATION_MS);
    const pipe = (bucket: number) =>
      PIPE_PREFIX +
      'lim-apple-' +
      crypto.createHmac('sha256', secret).update(`${registryEndpoint}\n${bucket}`).digest('hex').slice(0, 32);
    // A session listens for APPLE_SESSION_TTL_MS, so it may have started a few rotations ago.
    const running = Array.from({ length: Math.ceil(APPLE_SESSION_TTL_MS / PIPE_ROTATION_MS) + 1 }, (_, i) =>
      pipe(bucket - i),
    );
    return { listen: running[0]!, running };
  }
  const key = crypto.createHash('sha256').update(registryEndpoint).digest('hex').slice(0, 12);
  const base = options.privateBase !== undefined ? options.privateBase : userPrivateBase(platform);
  // Another user can create a folder in /tmp first, so it is only the fallback. /tmp is short
  // enough for macOS's 104-byte socket path limit and is cleared on reboot.
  const dirs =
    options.dir ?
      [options.dir]
    : [...(base ? [path.join(base, 'lim-apple')] : []), path.join('/tmp', `lim-apple-${os.userInfo().uid}`)];
  const running = dirs.map((dir) => path.join(dir, `${key}.sock`));
  return { listen: running[0]!, running };
}

/**
 * A folder only this user can enter, found without the shell's environment: macOS's per-user
 * temporary folder (what TMPDIR normally points to), or the login session's /run/user/<uid> on
 * Linux.
 */
function userPrivateBase(platform: NodeJS.Platform): string | undefined {
  let dir: string | undefined;
  if (platform === 'darwin') {
    try {
      dir = execFileSync('/usr/bin/getconf', ['DARWIN_USER_TEMP_DIR'], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim();
    } catch {}
  } else if (platform === 'linux') {
    dir = `/run/user/${os.userInfo().uid}`;
  }
  return dir && isPrivateDir(dir) ? path.resolve(dir) : undefined;
}

/**
 * Makes the socket folder of a sign-in, so a folder another user took fails before the user
 * types a password.
 */
export function prepareAppleSessionAddress(address: AppleSessionAddress): void {
  if (!isPipe(address.listen)) ensurePrivateDir(path.dirname(address.listen));
}

/**
 * Pipe names are global on Windows and Node can't restrict who creates one, so another user
 * could claim a session's name first. The name is derived from details of this user's AppData
 * folders that other users can't read, which makes it hard to predict, and it rotates so that
 * seeing one session's pipe doesn't reveal the next one's. The folders come from the account's
 * profile rather than the environment, so every shell of the user derives the same names.
 */
function windowsUserSecret(): string {
  const { username, homedir } = os.userInfo();
  const parts = [username];
  for (const dir of [path.join(homedir, 'AppData', 'Local'), path.join(homedir, 'AppData', 'Roaming')]) {
    try {
      const stats = fs.statSync(dir, { bigint: true });
      parts.push(`${stats.ino}:${stats.birthtimeNs}`);
    } catch {}
  }
  return parts.join('\n');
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

/**
 * Connects to the first session daemon listening on one of endpoints, or returns undefined
 * when none is running.
 */
export async function connectAppleSession(
  endpoints: string | string[],
): Promise<AppleSessionConnection | undefined> {
  for (const endpoint of typeof endpoints === 'string' ? [endpoints] : endpoints) {
    if (!isPipe(endpoint) && !isPrivateDir(path.dirname(endpoint))) continue;
    const socket = await new Promise<net.Socket | undefined>((resolve) => {
      const socket = net.createConnection(endpoint);
      socket.once('connect', () => {
        socket.removeAllListeners('error');
        resolve(socket);
      });
      socket.once('error', () => resolve(undefined));
    });
    if (socket) return new AppleSessionConnection(socket);
  }
  return undefined;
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
    throw new Error(
      `${dir} belongs to another user or others can open it, so the Apple session cannot use it. Remove it, or ask an administrator to, then sign in again.`,
    );
}

export interface ServeAppleSessionOptions {
  relay: Pick<AppleRelayWebSocketClient, 'request' | 'close'>;
  account: string;
  /** A Unix socket path or a Windows pipe name. */
  socketPath: string;
  /** Endpoints of running sessions to end first; defaults to socketPath. */
  replace?: string[];
  ttlMs?: number;
  graceMs?: number;
  relayCheckIntervalMs?: number;
  /**
   * Sends traffic over an idle relay so it stays open. Resolves false when Apple no longer
   * accepts the session, which ends it.
   */
  keepAlive?: () => Promise<boolean>;
  keepAliveIdleMs?: number;
  /** Called once the session has ended and the socket is gone. */
  onEnd: () => void;
}

/**
 * Serves relay requests on a Unix socket or Windows pipe until the session expires, the relay closes or a
 * command ends it. A running session for the same registry is ended first, so the newest
 * sign-in wins.
 */
export async function serveAppleSession(options: ServeAppleSessionOptions): Promise<{ expiresAt: number }> {
  const { relay, account, socketPath } = options;
  const ttlMs = options.ttlMs ?? APPLE_SESSION_TTL_MS;
  const graceMs = options.graceMs ?? EXPIRY_GRACE_MS;
  const pipe = isPipe(socketPath);
  if (!pipe) ensurePrivateDir(path.dirname(socketPath));

  for (const endpoint of options.replace ?? [socketPath]) {
    const previous = await connectAppleSession(endpoint);
    if (!previous) continue;
    await previous.end().catch(() => {});
    previous.close();
  }
  if (!pipe) {
    try {
      fs.unlinkSync(socketPath);
    } catch {}
  }

  const connections = new Set<net.Socket>();
  let listening = true;
  let ended = false;
  let socketInode: number | undefined;
  const timers: NodeJS.Timeout[] = [];
  let lastRelayActivity = Date.now();
  let keepingAlive = false;
  let inFlight = 0;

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
        inFlight++;
        try {
          return await relay.request(request.type, request.payload);
        } finally {
          inFlight--;
          lastRelayActivity = Date.now();
        }
      default:
        throw new Error('Unknown Apple session request.');
    }
  }

  function removeSocket(): void {
    // A pipe goes away with the server. Another sign-in may have replaced the socket; leave
    // its file alone.
    if (pipe) return;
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
  if (!pipe) {
    fs.chmodSync(socketPath, 0o600);
    socketInode = fs.statSync(socketPath).ino;
  }

  const expiresAt = Date.now() + ttlMs;
  timers.push(
    setTimeout(() => {
      stopListening();
      if (connections.size === 0) end();
      else timers.push(setTimeout(end, graceMs));
    }, ttlMs),
    setInterval(() => {
      if (!relayIsOpen(relay)) return end();
      const { keepAlive } = options;
      // A command's request in flight is activity too; never probe beside it.
      if (!keepAlive || keepingAlive || inFlight > 0) return;
      if (Date.now() - lastRelayActivity < (options.keepAliveIdleMs ?? KEEPALIVE_IDLE_MS)) return;
      keepingAlive = true;
      keepAlive()
        .then((valid) => {
          lastRelayActivity = Date.now();
          if (!valid) end();
        }, end)
        .finally(() => {
          keepingAlive = false;
        });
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
      replace: string[];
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
    windowsHide: true,
    stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
  }) as unknown as DaemonProcess;
}

export interface AppleSignInInput {
  registryApiUrl: string;
  token: string;
  account: string;
  password: string;
  address: AppleSessionAddress;
  verificationCode: () => Promise<string>;
}

/** Signs in inside a new session daemon and resolves once it serves requests on address.listen. */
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
        socketPath: input.address.listen,
        replace: input.address.running,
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
  let replace: string[] = [];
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
        ({ account, socketPath, replace } = message);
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
      const relay = session.relay;
      const { expiresAt } = await serve({
        relay,
        account,
        socketPath,
        replace,
        // Reading the App Store Connect session is cheap and tells whether Apple still accepts it.
        keepAlive: async () => {
          const { status } = await fetchAppleAccountSession(relay);
          return status !== 401 && status !== 403;
        },
        onEnd: () => exit(0),
      });
      serving = true;
      channel.send({ type: 'ready', expiresAt });
    })().catch(fail);
  });
}

// Entry point when spawned by signInAppleSession.
if (require.main === module) {
  runAppleSessionDaemon(process as unknown as DaemonChannel, (code) => process.exit(code));
}
