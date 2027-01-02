import { ephemeralKey, proof, type SigningKey } from '@limrun/device-keys';
import type { MergedRequestInit } from '../internal/types';

/** A workload JWT, or a function that returns the current one on every exchange. */
export type WorkloadToken = string | (() => string | Promise<string>);

/**
 * Returns the identity JWT to exchange, read again for every exchange. Null means an egress proxy
 * adds the JWT to the exchange request, so the client sends none.
 */
export type WorkloadIdentityReader = () => Promise<string | null>;

export const injectedWorkloadIdentityReader: WorkloadIdentityReader = async () => null;

export function workloadTokenReader(token: WorkloadToken): WorkloadIdentityReader {
  return async () => (typeof token === 'function' ? await token() : token);
}

export function workloadTokenFileReader(path: string): WorkloadIdentityReader {
  return async () => {
    const { readFile } = await import('node:fs/promises');
    return readFile(path, 'utf8');
  };
}

/** Refreshes workload credentials without retaining the identity JWT. */
export class WorkloadCredentials {
  private key?: Promise<SigningKey>;
  private cached?: { token: string; expires: number; refreshAt: number };
  private pending: Promise<string> | undefined;

  /** endpoint is the token service. Without one, every exchange fails rather than go elsewhere. */
  constructor(
    private endpoint: string | undefined,
    private readIdentity: WorkloadIdentityReader,
    private fetcher: typeof fetch,
    private fetchOptions?: MergedRequestInit,
    private bindingId?: string,
  ) {}

  async headers(method: string, target: URL, api: string): Promise<Record<string, string>> {
    if (!this.bindingId) return { Authorization: 'Bearer ' + (await this.get()) };
    if (
      target.origin !== new URL(api).origin &&
      (!this.endpoint || target.origin !== new URL(this.endpoint).origin)
    )
      throw new Error('Refusing to send workload credentials to another origin');
    const access = await this.get();
    return {
      Authorization: 'DPoP ' + access,
      DPoP: await proof(await this.key!, method.toUpperCase(), target, access),
    };
  }

  async get(): Promise<string> {
    if (this.cached && this.cached.refreshAt > Date.now()) return this.cached.token;
    if (!this.pending)
      this.pending = this.exchange().finally(() => {
        this.pending = undefined;
      });
    return this.pending;
  }

  private async exchange(): Promise<string> {
    if (!this.endpoint)
      throw new Error(
        "A Limrun workload identity is exchanged at the region's token service; set STS_URL or LIMRUN_STS_BASE_URL",
      );
    const identity = await this.readIdentity();
    const jwt =
      identity === null ? undefined
      : typeof identity === 'string' ? identity.trim()
      : '';
    if (jwt !== undefined && (!jwt || jwt.length > 32768))
      throw new Error('Workload identity token must be a JWT of at most 32768 characters');
    const start = Date.now();
    const endpoint = `${this.endpoint.replace(/\/$/, '')}/v1/access_tokens`;
    const response = await this.fetcher(endpoint, {
      ...(this.fetchOptions as RequestInit),
      method: 'POST',
      headers:
        this.bindingId ?
          {
            'Content-Type': 'application/x-www-form-urlencoded',
            DPoP: await proof(await (this.key ??= ephemeralKey()), 'POST', new URL(endpoint)),
          }
        : { Authorization: `Bearer ${jwt}`, 'Content-Type': 'application/json' },
      body:
        this.bindingId ?
          new URLSearchParams({
            grant_type: 'urn:ietf:params:oauth:grant-type:token-exchange',
            subject_token_type: 'urn:ietf:params:oauth:token-type:jwt',
            ...(jwt !== undefined && { subject_token: jwt }),
            audience: this.bindingId,
          }).toString()
        : JSON.stringify({}),
      signal: AbortSignal.timeout(30_000),
      redirect: 'error',
    });
    if (!response.ok) throw new Error(`Workload token exchange returned HTTP ${response.status}`);
    const body = (await response.json()) as {
      token?: string;
      expiresAt: string;
      access_token?: string;
      expires_in?: number;
      token_type?: string;
    };
    const token = this.bindingId ? body.access_token : body.token;
    if (typeof token !== 'string' || !token)
      throw new Error('Workload token exchange returned no access token');
    if (
      this.bindingId &&
      (body.token_type !== 'DPoP' ||
        typeof body.expires_in !== 'number' ||
        !Number.isInteger(body.expires_in) ||
        body.expires_in < 1 ||
        body.expires_in > 14400)
    )
      throw new Error('Workload token exchange returned an invalid token response');
    const expires = this.bindingId ? start + body.expires_in! * 1000 : Date.parse(body.expiresAt);
    if (!Number.isFinite(expires) || expires <= Date.now())
      throw new Error('Workload token exchange returned an invalid expiration');
    this.cached = { token, expires, refreshAt: expires - Math.min(60_000, (expires - start) * 0.2) };
    return token;
  }
}
