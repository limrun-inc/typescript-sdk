import fs from 'fs';
import os from 'os';
import path from 'path';

const ANDROID_TID = 'android_usea_01m02anjqredzr42pcn8s8jx90';
const API_URL = `https://node.example/v1/${ANDROID_TID}/api`;
const HOUR = 3600;

function instanceToken(secondsLeft: number): string {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const exp = Math.floor(Date.now() / 1000) + secondsLeft;
  return `lim_st_${encode({ alg: 'EdDSA' })}.${encode({ iss: 'limrun', exp })}.signature`;
}

describe('an instance that outlives its token', () => {
  let home: string;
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
    jest.restoreAllMocks();
    fs.rmSync(home, { recursive: true, force: true });
  });

  const remember = (id: string, token: string) =>
    config.setLastInstance({ id, type: 'android', apiUrl: API_URL, token });

  /** Stands in for a running daemon: a live pid and the state it connects with. */
  function runDaemon(token: string): void {
    daemon.saveState(ANDROID_TID, {
      instanceId: ANDROID_TID,
      instanceType: 'android',
      apiUrl: API_URL,
      token,
    });
    fs.writeFileSync(daemon.pidFile(ANDROID_TID), String(process.pid));
  }

  it('asks the API for a new token and remembers it', async () => {
    remember(ANDROID_TID, instanceToken(-HOUR));
    const fresh = instanceToken(12 * HOUR);
    const get = jest.fn().mockResolvedValue({
      metadata: { id: ANDROID_TID },
      status: { apiUrl: API_URL, token: fresh },
    });
    const lim = { androidInstances: { get } } as never;

    const connection = await factory.resolveAndroidConnection(lim, config.loadLastAndroidInstance()!);
    expect(connection.token).toBe(fresh);

    await factory.resolveAndroidConnection(lim, config.loadAndroidInstanceCache(ANDROID_TID)!);
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('keeps the token of a target set by URL, which the API cannot renew', () => {
    const expired = instanceToken(-HOUR);
    remember('android_local_0123456789ab', expired);
    expect(config.loadLastAndroidInstance()?.token).toBe(expired);
  });

  it('hands a renewed token to a daemon that still has the expired one', async () => {
    const fresh = instanceToken(12 * HOUR);
    remember(ANDROID_TID, fresh);
    runDaemon(instanceToken(-HOUR));

    await expect(factory.ensureDaemonSession(config.loadLastAndroidInstance()!)).resolves.toBe(true);
    expect(daemon.loadState(ANDROID_TID)?.token).toBe(fresh);
  });

  it('connects directly, which renews the token, while neither has a valid one', async () => {
    remember(ANDROID_TID, instanceToken(-HOUR));
    runDaemon(instanceToken(-HOUR));

    await expect(factory.ensureDaemonSession(config.loadLastAndroidInstance()!)).resolves.toBe(false);
  });
});
