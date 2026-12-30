import net from 'net';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { spawn } from 'child_process';
import Limrun, { createInstanceClient, Ios, type InstanceClient, type MacosClient } from '@limrun/api';
import { type InstanceType } from './instance-client-factory';

// Unix sockets have a 104-108 byte path limit depending on OS.
// macOS tmpdir is long (~50 chars), instance IDs are ~40 chars.
// We use ~/.lim/sessions/ (shorter) and a short hash of the instance ID for the dir name.
import crypto from 'crypto';

const SESSIONS_ROOT = path.join(os.homedir(), '.lim', 'sessions');
/** How often the daemon checks whether it has been idle long enough to exit. */
const IDLE_CHECK_INTERVAL_MS = 60 * 1000;
/** The daemon exits after this long without a command, so idle daemons don't accumulate. */
const INACTIVITY_TIMEOUT_MS = 30 * 60 * 1000;

export { SESSIONS_ROOT };

// ---------- Per-instance paths ----------

/** Short 8-char hash of the instance ID to keep socket path under 104 bytes. */
function sessionKey(instanceId: string): string {
  return crypto.createHash('sha1').update(instanceId).digest('hex').slice(0, 8);
}

export function sessionDir(instanceId: string): string {
  return path.join(SESSIONS_ROOT, sessionKey(instanceId));
}

export function socketPath(instanceId: string): string {
  return path.join(sessionDir(instanceId), 's.sock');
}

export function pidFile(instanceId: string): string {
  return path.join(sessionDir(instanceId), 'd.pid');
}

export function stateFile(instanceId: string): string {
  return path.join(sessionDir(instanceId), 'state.json');
}

// ---------- State ----------

/** The instances a daemon serves: the device types and macOS. */
export type SessionInstanceType = InstanceType | 'macos';

export interface SessionState {
  instanceId: string;
  instanceType: SessionInstanceType;
  apiUrl: string;
  adbUrl?: string;
  token: string;
}

function ensureDir(dir: string): void {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  }
}

export function saveState(instanceId: string, state: SessionState): void {
  ensureDir(sessionDir(instanceId));
  // Renamed into place, because a running daemon can read the file at any time.
  const tmp = `${stateFile(instanceId)}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, stateFile(instanceId));
}

export function loadState(instanceId: string): SessionState | null {
  const p = stateFile(instanceId);
  if (!fs.existsSync(p)) return null;
  try {
    return JSON.parse(fs.readFileSync(p, 'utf-8'));
  } catch {
    return null;
  }
}

export function clearSession(instanceId: string): void {
  const dir = sessionDir(instanceId);
  try {
    // A process that died in saveState can leave a temporary copy, which also holds the token.
    for (const name of fs.readdirSync(dir)) {
      if (name.startsWith('state.json')) fs.unlinkSync(path.join(dir, name));
    }
  } catch {}
  try {
    fs.unlinkSync(path.join(dir, 's.sock'));
  } catch {}
  try {
    fs.unlinkSync(path.join(dir, 'd.pid'));
  } catch {}
  try {
    fs.rmdirSync(dir);
  } catch {}
}

/**
 * The token for a client opened with this state: the one a later command saved, or its own when
 * the session has moved to another URL, because a token goes only to the URL it came with.
 */
export function sessionToken(instanceId: string, opened: SessionState): string {
  const current = loadState(instanceId);
  return current?.apiUrl === opened.apiUrl ? current.token : opened.token;
}

// ---------- Daemon lifecycle helpers ----------

export function isDaemonRunning(instanceId: string): boolean {
  const pf = pidFile(instanceId);
  if (!fs.existsSync(pf)) return false;
  const pid = parseInt(fs.readFileSync(pf, 'utf-8').trim(), 10);
  if (isNaN(pid)) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    // Process gone — clean up stale files
    try {
      fs.unlinkSync(pf);
    } catch {}
    try {
      fs.unlinkSync(socketPath(instanceId));
    } catch {}
    return false;
  }
}

export function getDaemonPid(instanceId: string): number | null {
  const pf = pidFile(instanceId);
  if (!fs.existsSync(pf)) return null;
  const pid = parseInt(fs.readFileSync(pf, 'utf-8').trim(), 10);
  return isNaN(pid) ? null : pid;
}

export function stopDaemon(instanceId: string): void {
  const pid = getDaemonPid(instanceId);
  if (pid) {
    try {
      process.kill(pid, 'SIGTERM');
    } catch {}
  }
  clearSession(instanceId);
}

/** A spawn lock older than this is from a crashed process and can be taken over. */
const SPAWN_LOCK_STALE_MS = 20 * 1000;

/** A lock is stale when its holder process is dead, or by age if unreadable. */
function isSpawnLockStale(lock: string): boolean {
  const holder = parseInt(fs.readFileSync(lock, 'utf-8').trim(), 10);
  if (!isNaN(holder)) {
    try {
      process.kill(holder, 0);
      return false;
    } catch {
      return true;
    }
  }
  return Date.now() - fs.statSync(lock).mtimeMs > SPAWN_LOCK_STALE_MS;
}

/**
 * Take the per-instance spawn lock so only one CLI process starts a daemon.
 * Returns false when another live process holds it; that process's daemon
 * serves us too, we just wait for it to become ready.
 */
function acquireSpawnLock(lock: string): boolean {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      fs.writeFileSync(lock, String(process.pid), { flag: 'wx', mode: 0o600 });
      return true;
    } catch {
      try {
        if (!isSpawnLockStale(lock)) return false;
        fs.unlinkSync(lock);
      } catch {
        return false;
      }
    }
  }
  return false;
}

/**
 * Spawn a detached daemon process for the instance and wait until it is ready.
 * Ready means the socket exists and the daemon has written its live pid; the
 * socket alone is not enough because a stale file or the window before the
 * pid write would make sendCommand fail its liveness check.
 * Saves the session state first so the daemon can read the credentials.
 * Concurrent callers are single-flighted through a lock file: only one spawns,
 * the rest wait for the same daemon. Rejects if it is not ready within waitMs.
 */
export async function spawnSessionDaemon(state: SessionState, opts: { waitMs?: number } = {}): Promise<void> {
  const id = state.instanceId;
  saveState(id, state);

  const lock = path.join(sessionDir(id), 'spawn.lock');
  const ownsLock = acquireSpawnLock(lock);

  let child: ReturnType<typeof spawn> | undefined;
  if (ownsLock) {
    const daemonScript = path.join(__dirname, 'daemon.js');
    child = spawn(process.execPath, [daemonScript], {
      detached: true,
      stdio: 'ignore',
      env: { ...process.env, LIM_DAEMON_INSTANCE_ID: id },
    });
    child.unref();
  }

  const sock = socketPath(id);
  const startTime = Date.now();
  const timeout = opts.waitMs ?? 15000;

  try {
    await new Promise<void>((resolve, reject) => {
      child?.on('error', reject);

      const check = () => {
        if (fs.existsSync(sock) && isDaemonRunning(id)) {
          resolve();
          return;
        }
        // The lock holder released without a daemon coming up; fail now
        // instead of waiting out the full timeout.
        if (!ownsLock && !fs.existsSync(lock)) {
          reject(new Error('Daemon spawned by a concurrent command failed to start'));
          return;
        }
        if (Date.now() - startTime > timeout) {
          reject(new Error(`Daemon failed to start within ${Math.round(timeout / 1000)} seconds`));
          return;
        }
        setTimeout(check, 100);
      };

      setTimeout(check, 100);
    });
  } catch (err) {
    // Don't leave a half-started daemon behind: after the lock is released
    // it could race a follow-up spawn on the socket and pid files.
    try {
      child?.kill();
    } catch {}
    throw err;
  } finally {
    if (ownsLock) {
      try {
        fs.unlinkSync(lock);
      } catch {}
    }
  }
}

/**
 * List all instance IDs that have an active daemon running.
 */
export function listActiveSessions(): { instanceId: string; pid: number }[] {
  if (!fs.existsSync(SESSIONS_ROOT)) return [];
  const results: { instanceId: string; pid: number }[] = [];
  for (const entry of fs.readdirSync(SESSIONS_ROOT)) {
    const dir = path.join(SESSIONS_ROOT, entry);
    if (!fs.statSync(dir).isDirectory()) continue;
    const pf = path.join(dir, 'd.pid');
    if (!fs.existsSync(pf)) continue;
    const pid = parseInt(fs.readFileSync(pf, 'utf-8').trim(), 10);
    if (isNaN(pid)) continue;
    // Read state.json to get the actual instance ID (dir name is a hash)
    const sf = path.join(dir, 'state.json');
    let instanceId = entry; // fallback to hash
    try {
      const state = JSON.parse(fs.readFileSync(sf, 'utf-8'));
      if (state.instanceId) instanceId = state.instanceId;
    } catch {}
    try {
      process.kill(pid, 0);
      results.push({ instanceId, pid });
    } catch {
      // Stale — clean up
      try {
        fs.unlinkSync(pf);
      } catch {}
      try {
        fs.unlinkSync(path.join(dir, 's.sock'));
      } catch {}
      try {
        fs.unlinkSync(sf);
      } catch {}
      try {
        fs.rmdirSync(dir);
      } catch {}
    }
  }
  return results;
}

// ---------- Protocol ----------

export interface DaemonRequest {
  command: string;
  args: unknown[];
}

export interface DaemonResponse {
  type: 'stdout' | 'stderr' | 'result' | 'done';
  data?: unknown;
  exitCode?: number;
  /** On stderr: the failed command's error code, when the instance reported one. */
  code?: string;
  /** On stderr: whether a failed text command's input reached the app. */
  written?: string;
}

// ---------- macOS commands ----------

/**
 * Runs one macOS command. Each takes its MacosClient method's arguments in order, and the names
 * match the iOS and Android commands that do the same thing.
 */
export async function macosCommand(client: MacosClient, command: string, args: unknown[]): Promise<unknown> {
  switch (command) {
    case 'screenshot':
      // Responses are JSON lines, so the JPEG travels as base64, as iOS screenshots do.
      return { base64: (await client.screenshot()).toString('base64') };
    case 'tap':
      return client.tap(...(args as Parameters<MacosClient['tap']>));
    case 'type':
      return client.typeText(...(args as Parameters<MacosClient['typeText']>));
    case 'press-key':
      return client.pressKey(...(args as Parameters<MacosClient['pressKey']>));
    case 'scroll':
      return client.scroll(...(args as Parameters<MacosClient['scroll']>));
    case 'drag':
      return client.drag(...(args as Parameters<MacosClient['drag']>));
    case 'launch-app':
      return client.launchApp(...(args as Parameters<MacosClient['launchApp']>));
    case 'terminate-app':
      return client.terminateApp(...(args as Parameters<MacosClient['terminateApp']>));
    case 'list-apps':
      return client.listApps();
    case 'list-simulators':
      return client.listSimulators();
    case 'install-app':
      return client.installApp(...(args as Parameters<MacosClient['installApp']>));
    case 'app-log-tail':
      return client.appLogTail(...(args as Parameters<MacosClient['appLogTail']>));
    case 'read-element-tree':
      return client.readElementTree(...(args as Parameters<MacosClient['readElementTree']>));
    case 'focused-element':
      return client.focusedElement();
    case 'tap-element':
      return client.tapElement(...(args as Parameters<MacosClient['tapElement']>));
    case 'set-text':
      return client.setElementValue(...(args as Parameters<MacosClient['setElementValue']>));
    default:
      throw new Error(`Unknown command: ${command}`);
  }
}

// ---------- Daemon server ----------

/**
 * Start the daemon server. The instance ID is read from LIM_DAEMON_INSTANCE_ID env var.
 */
export function startDaemonServer(): void {
  const instanceId = process.env.LIM_DAEMON_INSTANCE_ID;
  if (!instanceId) {
    console.error('LIM_DAEMON_INSTANCE_ID env var is required');
    process.exit(1);
  }

  const dir = sessionDir(instanceId);
  const sock = socketPath(instanceId);
  const pid = pidFile(instanceId);

  // Another live daemon already serves this instance. Exit instead of
  // unlinking its socket and overwriting its pid file.
  if (isDaemonRunning(instanceId)) {
    process.exit(0);
  }

  ensureDir(dir);

  // Clean up stale socket
  try {
    fs.unlinkSync(sock);
  } catch {}

  type SessionClient = InstanceClient | Ios.InstanceClient | MacosClient;
  let instanceClient: SessionClient | null = null;
  let instanceType: SessionInstanceType | null = null;
  let lastCommandAt = Date.now();
  let idleCheckInterval: NodeJS.Timeout | undefined;

  type Session = { type: SessionInstanceType; client: SessionClient };
  let connecting: Promise<Session> | undefined;

  async function getClient(): Promise<Session> {
    // It has given up reconnecting, for example after a minute without network.
    if (instanceClient?.getConnectionState() === 'disconnected') disconnectClient();
    if (instanceClient && instanceType) {
      return { type: instanceType, client: instanceClient };
    }
    // Commands that arrive together share one connection.
    return (connecting ??= connect().finally(() => (connecting = undefined)));
  }

  async function connect(): Promise<Session> {
    const state = loadState(instanceId!);
    if (!state) throw new Error('No active session state found.');

    instanceType = state.instanceType;
    const token = () => sessionToken(instanceId!, state);

    if (state.instanceType === 'macos') {
      // createClient authenticates with the instance token alone, so the placeholder key is never sent.
      instanceClient = await new Limrun({ apiKey: 'unauthenticated' }).macosInstances.createClient({
        apiUrl: state.apiUrl,
        token,
        logLevel: 'warn',
      });
    } else if (state.instanceType === 'android') {
      instanceClient = await createInstanceClient({
        apiUrl: state.apiUrl,
        adbUrl: state.adbUrl,
        token,
      });
    } else {
      instanceClient = await Ios.createInstanceClient({
        apiUrl: state.apiUrl,
        token,
      });
    }

    return { type: instanceType, client: instanceClient };
  }

  function disconnectClient(): void {
    if (instanceClient) {
      try {
        instanceClient.disconnect();
      } catch {}
      instanceClient = null;
      instanceType = null;
    }
  }

  // The daemon deliberately sends no instance keep-alives: it must not extend
  // the instance's inactivityTimeout beyond what actual commands do. It only
  // exits itself once it has been idle long enough.
  function startIdleExitLoop(): void {
    if (idleCheckInterval) {
      clearInterval(idleCheckInterval);
    }
    idleCheckInterval = setInterval(() => {
      if (Date.now() - lastCommandAt > INACTIVITY_TIMEOUT_MS) {
        shutdown();
      }
    }, IDLE_CHECK_INTERVAL_MS);
  }

  function send(socket: net.Socket, resp: DaemonResponse): void {
    try {
      socket.write(JSON.stringify(resp) + '\n');
    } catch {}
  }

  async function dispatch(socket: net.Socket, req: DaemonRequest): Promise<void> {
    const { command, args } = req;
    if (command !== 'ping') {
      lastCommandAt = Date.now();
    }

    try {
      if (command === 'ping') {
        send(socket, { type: 'result', data: 'pong' });
        send(socket, { type: 'done', exitCode: 0 });
        return;
      }

      if (command === 'shutdown') {
        disconnectClient();
        send(socket, { type: 'result', data: 'daemon shutting down' });
        send(socket, { type: 'done', exitCode: 0 });
        cleanup();
        process.exit(0);
      }

      if (command === 'status') {
        const state = loadState(instanceId!);
        send(socket, {
          type: 'result',
          data:
            state ?
              {
                ...state,
                daemonPid: process.pid,
                connected: instanceClient?.getConnectionState() === 'connected',
              }
            : { daemonPid: process.pid, connected: false },
        });
        send(socket, { type: 'done', exitCode: 0 });
        return;
      }

      // All other commands need an instance client
      const { type, client } = await getClient();
      if (type === 'macos') {
        const result = await macosCommand(client as MacosClient, command, args);
        send(socket, { type: 'result', data: result });
        send(socket, { type: 'done', exitCode: 0 });
        return;
      }

      let result: unknown;

      switch (command) {
        case 'screenshot':
          result = type === 'ios' ? await (client as any).screenshot(args[0]) : await client.screenshot();
          break;

        case 'tap':
          if (type === 'ios') {
            await (client as any).tap(args[0], args[1]);
          } else {
            await (client as any).tap({ x: args[0], y: args[1] });
          }
          result = { tapped: true, x: args[0], y: args[1] };
          break;

        case 'tap-element':
          if (type === 'ios') {
            result = await (client as any).tapElement(args[0], args[1]);
          } else {
            result = await (client as any).tap({ selector: args[0] });
          }
          break;

        case 'type':
          if (type === 'ios') {
            await (client as any).typeText(args[0], args[1], args[2]);
            result = { typed: true };
          } else {
            const target = typeof args[0] === 'string' || args[0] === undefined ? undefined : args[0];
            const text = typeof args[0] === 'string' ? args[0] : args[1];
            await (client as any).setText(target, text);
            result = { typed: true };
          }
          break;

        case 'set-text':
          if (type === 'ios') {
            result = await (client as any).setElementValue(args[0], args[1]);
          } else {
            const target = typeof args[1] === 'object' && args[1] !== null ? args[1] : undefined;
            result = await (client as any).setText(target, args[0]);
          }
          break;

        case 'press-key':
          await (client as any).pressKey(args[0], args[1]);
          result = { pressed: true, key: args[0] };
          break;

        case 'toggle-keyboard':
          if (type !== 'ios') throw new Error('toggle-keyboard is only supported on iOS instances');
          await (client as any).toggleKeyboard();
          result = { toggled: true };
          break;

        case 'scroll':
          if (type === 'ios') {
            await (client as any).scroll(args[0], args[1], args[2]);
          } else {
            const hasTarget = typeof args[0] === 'object' && args[0] !== null && !Array.isArray(args[0]);
            const hasUndefinedPlaceholder = args[0] === undefined && typeof args[1] === 'string';
            if (hasTarget) {
              await (client as any).scrollElement(args[0], args[1], args[2]);
            } else if (hasUndefinedPlaceholder) {
              await (client as any).scrollScreen(args[1], args[2]);
            } else {
              await (client as any).scrollScreen(args[0], args[1]);
            }
          }
          result = {
            scrolled: true,
            direction:
              typeof args[0] === 'object' && args[0] !== null && !Array.isArray(args[0]) ? args[1]
              : args[0] === undefined && typeof args[1] === 'string' ? args[1]
              : args[0],
          };
          break;

        case 'find-element':
          if (type !== 'android') throw new Error('find-element is only supported on Android instances');
          result = await (client as any).findElement(args[0], args[1]);
          break;

        case 'perform-actions': {
          const timeoutMs = typeof args[1] === 'number' ? args[1] : undefined;
          result = await (client as any).performActions(
            args[0],
            timeoutMs !== undefined ? { timeoutMs } : undefined,
          );
          break;
        }

        case 'element-tree':
          if (type === 'ios') {
            result = await (client as any).elementTree(undefined, args[0]);
          } else {
            result = await (client as any).getElementTree(args[0]);
          }
          break;

        // The tree with the keyboard, alert and idle state; element-tree keeps its bare array.
        case 'read-element-tree':
          if (type !== 'ios') throw new Error('read-element-tree is only supported on iOS instances');
          result = await (client as any).readElementTree(undefined, args[0]);
          break;

        case 'focused-element':
          if (type !== 'ios') throw new Error('focused-element is only supported on iOS instances');
          result = await (client as any).focusedElement();
          break;

        case 'device-info':
          if (type !== 'ios') throw new Error('info is only supported on iOS instances');
          result = await (client as any).getDeviceInfo();
          break;

        case 'open-url':
          await (client as any).openUrl(args[0]);
          result = { opened: true, url: args[0] };
          break;

        case 'set-wifi-bandwidth':
          if (type !== 'android')
            throw new Error('set-wifi-bandwidth is only supported on Android instances');
          await (client as any).setWifiBandwidth(args[0]);
          result = { updated: true, bandwidth: args[0] };
          break;

        case 'launch-app':
          if (type !== 'ios') throw new Error('launch-app is only supported on iOS instances');
          await (client as any).launchApp(args[0], args[1]);
          result = { launched: true, bundleId: args[0] };
          break;

        case 'terminate-app':
          if (type !== 'ios') throw new Error('terminate-app is only supported on iOS instances');
          await (client as any).terminateApp(args[0]);
          result = { terminated: true, bundleId: args[0] };
          break;

        case 'list-apps':
          if (type !== 'ios') throw new Error('list-apps is only supported on iOS instances');
          result = await (client as any).listApps();
          break;

        case 'install-app-by-name':
          if (type === 'ios') {
            result = await (client as any).installAppByName(args[0], args[1]);
          } else if (type === 'android') {
            await (client as any).installAppByName(args[0]);
            result = { sent: true };
          } else {
            throw new Error('install-app-by-name requires an iOS or Android instance');
          }
          break;

        case 'install-app':
          if (type === 'ios') {
            result = await (client as any).installApp(args[0], args[1]);
          } else {
            await (client as any).sendAsset(args[0]);
            result = { sent: true };
          }
          break;

        case 'start-recording':
          await (client as any).startRecording(
            type === 'ios' ? args[0]
            : args[0] ? { quality: args[0] }
            : undefined,
          );
          result = { recording: true };
          break;

        case 'stop-recording':
          result = await (client as any).stopRecording(args[0] || {});
          break;

        case 'app-log-tail':
          if (type !== 'ios') throw new Error('log is only supported on iOS instances');
          result = await (client as any).appLogTail(args[0], args[1] || 100);
          break;

        default:
          throw new Error(`Unknown command: ${command}`);
      }

      send(socket, { type: 'result', data: result });
      send(socket, { type: 'done', exitCode: 0 });
    } catch (err: any) {
      // The instance's error code and written fact survive the hop, so --json errors carry them.
      send(socket, {
        type: 'stderr',
        data: err.message || String(err),
        ...(typeof err?.code === 'string' ? { code: err.code } : {}),
        ...(typeof err?.written === 'string' ? { written: err.written } : {}),
      });
      send(socket, { type: 'done', exitCode: 1 });
    }
  }

  const server = net.createServer((socket) => {
    let buffer = '';
    socket.on('data', (chunk) => {
      buffer += chunk.toString();
      let idx: number;
      while ((idx = buffer.indexOf('\n')) !== -1) {
        const line = buffer.slice(0, idx).trim();
        buffer = buffer.slice(idx + 1);
        if (!line) continue;
        try {
          const req: DaemonRequest = JSON.parse(line);
          dispatch(socket, req).catch((err) => {
            send(socket, { type: 'stderr', data: err.message || String(err) });
            send(socket, { type: 'done', exitCode: 1 });
          });
        } catch {
          send(socket, { type: 'stderr', data: 'Invalid JSON request' });
          send(socket, { type: 'done', exitCode: 1 });
        }
      }
    });
    socket.on('error', () => {});
  });

  function cleanup(): void {
    if (idleCheckInterval) {
      clearInterval(idleCheckInterval);
      idleCheckInterval = undefined;
    }
    // Only remove files this process owns. If the pid file names another
    // process, a newer daemon took over and these are its files now.
    let owner: string | undefined;
    try {
      owner = fs.readFileSync(pid, 'utf-8').trim();
    } catch {}
    if (owner !== String(process.pid)) return;
    try {
      fs.unlinkSync(sock);
    } catch {}
    try {
      fs.unlinkSync(pid);
    } catch {}
  }

  function shutdown(): void {
    disconnectClient();
    server.close();
    cleanup();
    process.exit(0);
  }

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
  process.on('uncaughtException', (err) => {
    console.error('Daemon uncaught exception:', err);
    shutdown();
  });

  server.listen(sock, () => {
    startIdleExitLoop();
    fs.writeFileSync(pid, String(process.pid), { mode: 0o600 });
    try {
      fs.chmodSync(sock, 0o600);
    } catch {}
    console.error(`lim daemon started for ${instanceId} (pid ${process.pid})`);
  });

  server.on('error', (err) => {
    console.error('Daemon server error:', err);
    cleanup();
    process.exit(1);
  });
}

// Entry point when run directly as a subprocess
if (require.main === module) {
  startDaemonServer();
}
