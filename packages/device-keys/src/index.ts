// RFC 9964 and RFC 7638. Keep required members in lexicographic order.
export type PublicKey =
  | { alg: 'ML-DSA-87'; kty: 'AKP'; pub: string }
  | { crv: 'P-384'; kty: 'EC'; x: string; y: string };

export interface SigningKey {
  jwk: PublicKey;
  sign(input: Uint8Array): Promise<Uint8Array>;
}

export function publicKey({ jwk }: SigningKey): PublicKey {
  return jwk.kty === 'AKP' ?
      { alg: 'ML-DSA-87', kty: 'AKP', pub: jwk.pub }
    : { crv: 'P-384', kty: 'EC', x: jwk.x, y: jwk.y };
}

async function generate(): Promise<CryptoKeyPair> {
  try {
    return (await crypto.subtle.generateKey('ML-DSA-87', false, ['sign', 'verify'])) as CryptoKeyPair;
  } catch (error) {
    // Choose a fallback only on enrollment, never after signing or exchange fails.
    if ((error as Error)?.name !== 'NotSupportedError') throw error;
    return crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-384' }, false, ['sign', 'verify']);
  }
}

async function webSigner(pair: CryptoKeyPair): Promise<SigningKey> {
  if (pair.privateKey.extractable) throw new Error('Expected a non-exportable signing key');
  const ml = pair.privateKey.algorithm.name === 'ML-DSA-87';
  const { pub, x, y, crv } = (await crypto.subtle.exportKey('jwk', pair.publicKey)) as JsonWebKey & {
    pub?: string;
  };
  let jwk: PublicKey;
  if (ml && pub) jwk = { alg: 'ML-DSA-87', kty: 'AKP', pub };
  else if (!ml && crv === 'P-384' && x && y) jwk = { crv, kty: 'EC', x, y };
  else throw new Error('Invalid signing key');
  return {
    jwk,
    async sign(input) {
      const algorithm = ml ? 'ML-DSA-87' : { name: 'ECDSA', hash: 'SHA-384' };
      return new Uint8Array(await crypto.subtle.sign(algorithm, pair.privateKey, new Uint8Array(input)));
    },
  };
}

/** One in-memory key per workload credential. No disk or browser storage. */
export async function ephemeralKey(): Promise<SigningKey> {
  return webSigner(await generate());
}

const encoder = new TextEncoder();
function encode(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

export async function digest(value: string): Promise<string> {
  return encode(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value))));
}

export async function proof(key: SigningKey, method: string, url: URL, access?: string): Promise<string> {
  const part = (value: object) => encode(encoder.encode(JSON.stringify(value)));
  const jwk = publicKey(key);
  const alg = jwk.kty === 'AKP' ? jwk.alg : 'ES384';
  const header = part({ typ: 'dpop+jwt', alg, jwk });
  const payload = part({
    jti: crypto.randomUUID(),
    iat: Math.floor(Date.now() / 1000),
    htm: method,
    htu: url.origin + url.pathname,
    ...(access && { ath: await digest(access) }),
  });
  const data = header + '.' + payload;
  const signature = await key.sign(encoder.encode(data));
  if (signature.length !== (alg === 'ML-DSA-87' ? 4627 : 96)) throw new Error('Invalid DPoP signature');
  return data + '.' + encode(signature);
}

export interface Access {
  access_token: string;
  token_type: 'DPoP';
  expires_in: number;
  session_id: string;
  refresh_token?: string;
  userTid?: string;
}
export function isAccess(value: Partial<Access>): value is Access {
  return (
    value?.token_type === 'DPoP' &&
    !!value.session_id &&
    !!value.access_token?.startsWith('lim_dp_') &&
    typeof value.expires_in === 'number' &&
    value.expires_in > 0 &&
    value.expires_in <= 900
  );
}

export async function signedFetch(
  fetcher: typeof fetch,
  input: Parameters<typeof fetch>[0],
  init: RequestInit | undefined,
  key: SigningKey,
  access: string,
) {
  const request = new Request(input, init);
  request.headers.set('Authorization', 'DPoP ' + access);
  request.headers.set('DPoP', await proof(key, request.method, new URL(request.url), access));
  return fetcher(request, { redirect: 'error' });
}

// A read/write transaction serializes two tabs opening the console for the first time.
// IndexedDB structured-clones the CryptoKey without exporting private material.
export async function browserKey(origin: string): Promise<SigningKey> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('limrun-device-keys', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('keys');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    const load = (candidate?: CryptoKeyPair) =>
      new Promise<CryptoKeyPair | undefined>((resolve, reject) => {
        const transaction = db.transaction('keys', candidate ? 'readwrite' : 'readonly');
        const store = transaction.objectStore('keys');
        const read = store.get(origin);
        read.onsuccess = () => {
          if (!read.result && candidate) store.add(candidate, origin);
        };
        transaction.oncomplete = () => resolve(read.result ?? candidate);
        transaction.onabort = () => reject(transaction.error);
      });
    const pair = (await load()) ?? (await load(await generate()));
    if (!pair) throw new Error('Missing browser key');
    return webSigner(pair);
  } finally {
    db.close();
  }
}
