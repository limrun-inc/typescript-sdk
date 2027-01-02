import Limrun, { AuthenticationError } from '@limrun/api';
import { createHash, generateKeyPairSync, createPrivateKey, sign, randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { type Access, type SigningKey, isAccess, proof, signedFetch } from './dpop';

type KeyRef = { kind: 'enclave' | 'software'; ref: string; x: string; y: string };
type Session = { key: KeyRef; access: string; refresh: string; expires: number };
const helper = join(__dirname, '../../bin/lim-session');

export function createKey(native = process.platform === 'darwin'): KeyRef {
  if (native && fs.existsSync(helper)) {
    const output = spawnSync(helper, [], { input: '', encoding: 'utf8', timeout: 10000 });
    if (output.status !== 2) {
      const [ref, raw] = (output.stdout ?? '').trim().split('\n');
      if (output.status !== 0 || !ref || !raw) throw new Error('Secure Enclave key creation failed.');
      const pub = Buffer.from(raw, 'base64');
      if (pub.length !== 65 || pub[0] !== 4) throw new Error('Invalid Secure Enclave public key.');
      return {
        kind: 'enclave',
        ref,
        x: pub.subarray(1, 33).toString('base64url'),
        y: pub.subarray(33).toString('base64url'),
      };
    }
  }
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const { x, y } = publicKey.export({ format: 'jwk' });
  return {
    kind: 'software',
    ref: privateKey.export({ format: 'pem', type: 'pkcs8' }).toString(),
    x: x!,
    y: y!,
  };
}

export function signer(key: KeyRef): SigningKey {
  return {
    x: key.x,
    y: key.y,
    async sign(input) {
      if (key.kind === 'enclave') {
        const result = spawnSync(helper, [], {
          input: key.ref + '\n' + Buffer.from(input).toString(),
          encoding: 'utf8',
          timeout: 10000,
        });
        if (result.status !== 0)
          throw new Error('Secure Enclave signing failed. Run lim login to enroll again.');
        return Buffer.from(result.stdout.trim(), 'base64');
      }
      return sign('sha256', input, { key: createPrivateKey(key.ref), dsaEncoding: 'ieee-p1363' });
    },
  };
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
          failure,
          'Session expired or revoked. Run lim login.',
          response.headers,
        );
      if (failure?.error === 'invalid_dpop_proof')
        throw new Error('Session proof rejected. Check the system clock and retry.');
      throw new Error('Unable to refresh session. Try again.');
    }
    const token = (await response.json()) as Access;
    if (!isAccess(token)) throw new Error('Invalid session response.');
    if (read().refresh !== s.refresh) throw new Error('Session changed. Retry the command.');
    s.access = token.access_token;
    s.expires = Date.now() + 1000 * token.expires_in;
    save(path, s);
    return s;
  });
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

export async function forgetSession(api: string) {
  if (!hasSession(api)) return;
  const path = file(api);
  const original = JSON.parse(fs.readFileSync(path, 'utf8')) as Session;
  try {
    const s = await current(api, fetch);
    if (s.refresh !== original.refresh) throw new Error('Session changed. Retry sign out.');
    const response = await signedFetch(
      fetch,
      new URL('/authn/logout', api),
      { method: 'POST', signal: AbortSignal.timeout(15000) },
      signer(s.key),
      s.access,
    );
    if (!response.ok) throw new Error('Sign out failed.');
  } finally {
    await withSessionLock(path, async () => {
      if (
        fs.existsSync(path) &&
        (JSON.parse(fs.readFileSync(path, 'utf8')) as Session).refresh === original.refresh
      )
        fs.rmSync(path, { force: true });
    });
  }
}
