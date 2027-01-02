// RFC 9449. Keep this implementation identical in lim and console until the shared SDK ships.
export interface SigningKey {
  x: string;
  y: string;
  sign(input: Uint8Array): Promise<Uint8Array>;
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

// RFC 7638 requires lexicographic member order and excludes optional members.
export function publicKey({ x, y }: SigningKey) {
  return { crv: 'P-256', kty: 'EC', x, y };
}

export async function proof(key: SigningKey, method: string, url: URL, access?: string): Promise<string> {
  const part = (value: object) => encode(encoder.encode(JSON.stringify(value)));
  const header = part({ typ: 'dpop+jwt', alg: 'ES256', jwk: publicKey(key) });
  const payload = part({
    jti: crypto.randomUUID(),
    iat: Math.floor(Date.now() / 1000),
    htm: method,
    htu: url.origin + url.pathname,
    ...(access && { ath: await digest(access) }),
  });
  const data = header + '.' + payload;
  const signature = await key.sign(encoder.encode(data));
  if (signature.length !== 64) throw new Error('Invalid ES256 signature');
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
