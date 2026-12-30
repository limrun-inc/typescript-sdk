import fs from 'fs';
import net from 'net';
import os from 'os';
import path from 'path';
import { buildManualInstanceRecord } from './set-instance';

const ANDROID_TID = 'android_usea_01m02anjqredzr42pcn8s8jx90';
const API_URL = `https://node.example/v1/${ANDROID_TID}/api`;
const HOUR = 3600;

function instanceToken(secondsLeft: number): string {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const scopes = [`android:${ANDROID_TID}:control`];
  const exp = Math.floor(Date.now() / 1000) + secondsLeft;
  return `lim_st_${encode({ alg: 'EdDSA' })}.${encode({ iss: 'limrun', scopes, exp })}.signature`;
}

describe('an instance that outlives its token', () => {
  let home: string;
  let server: net.Server | undefined;
  let config: typeof import('./config');
  let daemon: typeof import('./daemon');
  let factory: typeof import('./instance-client-factory');

  beforeEach(() => {
    // Short, because a Unix socket path has a length limit.
    home = fs.mkdtempSync(path.join(os.tmpdir(), 'lim-'));
    jest.spyOn(os, 'homedir').mockReturnValue(home);
    jest.isolateModules(() => {
      config = require('./config');
      daemon = require('./daemon');
      factory = require('./instance-client-factory');
    });
  });

  afterEach(() => {
    server?.close();
    server = undefined;
    jest.restoreAllMocks();
    fs.rmSync(home, { recursive: true, force: true });
  });

  /** An instance this machine created or looked up. */
  const remember = (token: string, apiUrl = API_URL) =>
    config.registerCreatedInstance({
      metadata: { id: ANDROID_TID },
      spec: {},
      status: { state: 'ready', apiUrl, token },
    } as never);

  /** Stands in for a running daemon: a live pid, the state it connects with and its status answer. */
  async function runDaemon(token: string, connected: boolean, apiUrl = API_URL): Promise<void> {
    daemon.saveState(ANDROID_TID, { instanceId: ANDROID_TID, instanceType: 'android', apiUrl, token });
    fs.writeFileSync(daemon.pidFile(ANDROID_TID), String(process.pid));
    server = net.createServer((socket) => {
      socket.on('error', () => {});
      socket.on('data', () =>
        socket.write(
          JSON.stringify({ type: 'result', data: { connected } }) +
            '\n' +
            JSON.stringify({ type: 'done', exitCode: 0 }) +
            '\n',
        ),
      );
    });
    await new Promise<void>((resolve) => server!.listen(daemon.socketPath(ANDROID_TID), resolve));
  }

  function api(token: string) {
    const get = jest.fn().mockResolvedValue({
      metadata: { id: ANDROID_TID },
      status: { apiUrl: API_URL, token },
    });
    return { get, lim: { androidInstances: { get } } as never };
  }

  it('asks the API for a new token once and remembers it', async () => {
    remember(instanceToken(-HOUR));
    const fresh = instanceToken(12 * HOUR);
    const { get, lim } = api(fresh);

    const connection = await factory.resolveAndroidConnection(lim, config.loadLastAndroidInstance()!);
    expect(typeof connection.token === 'function' && (await connection.token())).toBe(fresh);

    await factory.resolveAndroidConnection(lim, config.loadAndroidInstanceCache(ANDROID_TID)!);
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('keeps the token of a target set by URL and token, even when the token names the instance', () => {
    const expired = instanceToken(-HOUR);
    const record = buildManualInstanceRecord({ type: 'android', apiUrl: API_URL, token: expired });
    expect(record.id).toBe(ANDROID_TID);
    config.setLastInstance(record);
    expect(config.loadLastAndroidInstance()?.token).toBe(expired);
  });

  it('gives a daemon with an expired token the renewed one together with its URL', async () => {
    const fresh = instanceToken(12 * HOUR);
    remember(fresh);
    await runDaemon(instanceToken(-HOUR), false, 'https://old.example/api');

    await expect(factory.ensureDaemonSession(config.loadLastAndroidInstance()!)).resolves.toBe(true);
    expect(daemon.loadState(ANDROID_TID)).toMatchObject({ apiUrl: API_URL, token: fresh });
  });

  it('keeps using a daemon whose connection is still open', async () => {
    remember(instanceToken(-HOUR));
    await runDaemon(instanceToken(-HOUR), true);

    await expect(factory.ensureDaemonSession(config.loadLastAndroidInstance()!)).resolves.toBe(true);
  });

  it('leaves a daemon alone while its own token is valid', async () => {
    const own = instanceToken(HOUR);
    await runDaemon(own, true, 'https://pinned.example/api');

    const target = { id: ANDROID_TID, type: 'android' as const };
    await factory.resolveAndroidConnection(api(instanceToken(12 * HOUR)).lim, target);
    expect(daemon.loadState(ANDROID_TID)).toMatchObject({ apiUrl: 'https://pinned.example/api', token: own });
  });

  it('returns to the daemon after one direct connection, also for an instance it does not remember', async () => {
    const target = { id: ANDROID_TID, type: 'android' as const };
    await runDaemon(instanceToken(-HOUR), false);
    await expect(factory.ensureDaemonSession(target)).resolves.toBe(false);

    const fresh = instanceToken(12 * HOUR);
    await factory.resolveAndroidConnection(api(fresh).lim, target);
    expect(daemon.loadState(ANDROID_TID)?.token).toBe(fresh);
    await expect(factory.ensureDaemonSession(target)).resolves.toBe(true);
  });

  it('gives an open daemon client the renewed token, but never one of another URL', () => {
    const opened = {
      instanceId: ANDROID_TID,
      instanceType: 'android' as const,
      apiUrl: API_URL,
      token: instanceToken(-HOUR),
    };
    const fresh = instanceToken(12 * HOUR);
    daemon.saveState(ANDROID_TID, { ...opened, token: fresh });
    expect(daemon.sessionToken(ANDROID_TID, opened)).toBe(fresh);

    const pinned = { ...opened, apiUrl: 'https://pinned.example/api' };
    expect(daemon.sessionToken(ANDROID_TID, pinned)).toBe(pinned.token);
  });

  it('leaves no token behind when a session ends after a save that was cut short', () => {
    const token = instanceToken(HOUR);
    daemon.saveState(ANDROID_TID, {
      instanceId: ANDROID_TID,
      instanceType: 'android',
      apiUrl: API_URL,
      token,
    });
    fs.writeFileSync(path.join(daemon.sessionDir(ANDROID_TID), 'state.json.123.tmp'), token);
    daemon.clearSession(ANDROID_TID);
    expect(fs.existsSync(daemon.sessionDir(ANDROID_TID))).toBe(false);
  });
});
