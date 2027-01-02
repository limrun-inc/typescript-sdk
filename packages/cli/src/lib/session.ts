import Limrun, { AuthenticationError } from '@limrun/api';
import { createHash, randomUUID } from 'node:crypto';
import {
  type KeyRef,
  UnsupportedKeyError,
  createKey as newKey,
  signer as keySigner,
} from '@limrun/device-keys/node';
import * as fs from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { type Access, type SigningKey, isAccess, proof, signedFetch } from '@limrun/device-keys';

const helper = join(__dirname, '../../bin/lim-session');
export function signer(key: KeyRef) {
  try {
    return keySigner(key, helper);
  } catch (error) {
    if (error instanceof UnsupportedKeyError)
      throw new AuthenticationError(401, undefined, error.message, new Headers());
    throw error;
  }
}
type Session = { key: KeyRef; access: string; refresh: string; expires: number };
export function createKey(native = process.platform === 'darwin'): KeyRef {
  return newKey(native ? helper : undefined);
}
function file(api: string) {
  return join(
    homedir(),
    '.lim',
    'sessions',
    createHash('sha256').update(new URL(api).origin).digest('hex') + '.json',
  );
}
export function hasSession(api: string) {
  return !!api && fs.existsSync(file(api));
}

function save(path: string, session: Session) {
  fs.mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const tmp = path + '.' + randomUUID();
  fs.writeFileSync(tmp, JSON.stringify(session), { mode: 0o600, flag: 'wx' });
  fs.renameSync(tmp, path);
}
export async function storeSession(api: string, key: KeyRef, t: Access) {
  if (!isAccess(t) || !t.refresh_token?.startsWith('lim_dr_')) throw new Error('Invalid sign-in response.');
  const path = file(api);
  const session = {
    key,
    access: t.access_token,
    refresh: t.refresh_token,
    expires: Date.now() + t.expires_in * 1000,
  };
  await withSessionLock(path, async () => save(path, session));
}
export async function grantInit(
  key: SigningKey,
  url: URL,
  fields: Record<string, string>,
): Promise<RequestInit> {
  return {
    method: 'POST',
    headers: { DPoP: await proof(key, 'POST', url), 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: 'lim', ...fields }).toString(),
    redirect: 'error',
    signal: AbortSignal.timeout(30000),
  };
}

// Each command may be a separate process. Serialize refreshes and re-read the
// file after acquiring the lock so simultaneous commands share the new token.
async function current(api: string, fetcher: typeof fetch): Promise<Session> {
  const path = file(api);
  const read = () => JSON.parse(fs.readFileSync(path, 'utf8')) as Session;
  const valid = (s: Session) => s.expires > Date.now() + 60000;
  const cached = read();
  if (valid(cached)) return cached;
  return withSessionLock(path, async () => {
    const s = read();
    if (valid(s)) return s;
    const renewed = await refresh(api, s, fetcher);
    if (read().refresh !== s.refresh) throw new Error('Session changed. Retry the command.');
    save(path, renewed);
    return renewed;
  });
}

async function refresh(api: string, s: Session, fetcher: typeof fetch): Promise<Session> {
  const url = new URL('/authn/session/token', api);
  const response = await fetcher(
    url,
    await grantInit(signer(s.key), url, { grant_type: 'refresh_token', refresh_token: s.refresh }),
  );
  if (!response.ok) {
    const failure = (await response.json().catch(() => null)) as { error?: string } | null;
    if (failure?.error === 'invalid_grant')
      throw new AuthenticationError(
        401,
        undefined,
        'Session expired or revoked. Run lim login.',
        response.headers,
      );
    if (failure?.error === 'invalid_dpop_proof')
      throw new Error('Session proof rejected. Check the system clock and retry.');
    throw new Error('Unable to refresh session. Try again.');
  }
  const token = (await response.json()) as Access;
  if (!isAccess(token)) throw new Error('Invalid session response.');
  return { ...s, access: token.access_token, expires: Date.now() + 1000 * token.expires_in };
}

// Serialize every writer, including sign-in and sign-out in other terminals.
async function withSessionLock<T>(path: string, run: () => Promise<T>): Promise<T> {
  fs.mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const lock = path + '.lock';
  const until = Date.now() + 65000;
  for (;;) {
    try {
      fs.mkdirSync(lock, { mode: 0o700 });
      break;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
      if (Date.now() > until)
        throw new Error('Another lim command is updating this session. Retry in a moment.');
      const stat = fs.statSync(lock, { throwIfNoEntry: false });
      if (stat && stat.mtimeMs < Date.now() - 60000) {
        try {
          fs.rmdirSync(lock);
        } catch {
          /* Another command recovered it. */
        }
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  try {
    return await run();
  } finally {
    fs.rmdirSync(lock);
  }
}

// Event streams and snapshot helpers use buildRequest directly for each
// connection, bypassing fetch. Bind here so they and SDK retries get fresh proofs.
export function sessionClient(api: string): typeof Limrun {
  const origin = new URL(api).origin;
  return class extends Limrun {
    override async buildRequest(...args: Parameters<Limrun['buildRequest']>) {
      const result = await super.buildRequest(...args);
      const target = new URL(result.url);
      const headers = new Headers(result.req.headers);
      if (
        headers.has('Authorization') ||
        (target.origin !== origin &&
          !(origin === 'https://api.limrun.com' && target.origin === 'https://sts.limrun.com'))
      )
        return result;
      const s = await current(api, fetch);
      headers.set('Authorization', 'DPoP ' + s.access);
      headers.set('DPoP', await proof(signer(s.key), args[0].method.toUpperCase(), target, s.access));
      result.req.headers = headers;
      result.req.redirect = 'error';
      return result;
    }
  };
}

// Detach the exact local session under the writer lock before contacting the
// server. No network or parsing error can leave a broken login on disk.
export async function forgetSession(api: string): Promise<boolean> {
  if (!hasSession(api)) return true;
  const path = file(api);
  const raw = await withSessionLock(path, async () => {
    if (!fs.existsSync(path)) return undefined;
    const data = fs.readFileSync(path, 'utf8');
    fs.rmSync(path);
    return data;
  });
  if (raw === undefined) return true;
  let revoked = false;
  try {
    let s = JSON.parse(raw) as Session;
    if (s.expires <= Date.now() + 60000) s = await refresh(api, s, fetch);
    const response = await signedFetch(
      fetch,
      new URL('/authn/logout', api),
      { method: 'POST', signal: AbortSignal.timeout(15000) },
      signer(s.key),
      s.access,
    );
    revoked = response.ok;
  } catch {
    // Offline, corrupt or already expired. Only local removal is confirmed.
  }
  if (hasSession(api)) throw new Error('A new session was saved during logout. It is still signed in.');
  return revoked;
}
