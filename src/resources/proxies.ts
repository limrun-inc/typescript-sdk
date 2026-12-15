import { APIResource } from '../core/resource';
import { RequestOptions } from '../internal/request-options';
import { buildHeaders } from '../internal/headers';

/** A running instance that named a proxy at create. */
export interface ProxyInstance {
  id: string;
  /** The instance's product: `ios`, `android` or `macos`. */
  platform: string;
  state: string;
}

/**
 * A forward proxy of yours, such as a residential proxy provider's endpoint, and the domains
 * instances send through it. Limrun connects to it over TLS and never passes the password to an
 * instance.
 */
export interface Proxy {
  id: string;
  /** The name instances use in `spec.proxy`. */
  name: string;
  /** The proxy's address, as `https://host:port`. */
  url: string;
  /**
   * The proxy username. Some providers put an account key in it, so it is returned only to a
   * caller who may change the proxy. Absent too when the username is kept in a secret.
   */
  username?: string;
  /** The ID of the secret holding the proxy username. Its value is never returned. */
  usernameSecret?: string;
  /**
   * The ID of the secret holding the proxy password. Absent for a proxy whose provider takes only
   * a username.
   */
  passwordSecret?: string;
  /**
   * Exact names or `*.` wildcards, such as `example.com` and `*.example.org`, or the single entry
   * `*` for a proxy that takes all traffic.
   */
  domains: string[];
  /**
   * The running instances that named this proxy at create and that the caller may read. An
   * instance records the proxy's ID, so a proxy made again under the same name starts with none.
   */
  instances: ProxyInstance[];
  createdAt: string;
}

export interface ProxyCreateParams {
  /** Lowercase letters, digits and dashes, at most 63 characters. */
  name: string;
  /**
   * The proxy's address, as `https://host:port`. Only `https` is accepted, so the credentials
   * never travel unencrypted.
   */
  url: string;
  /**
   * The proxy username. `{instance}` in it becomes a stable key per instance, which providers use
   * to keep one session on one IP. It is stored as written, so give `usernameSecret` instead when
   * your provider's username is itself a key. Exactly one of the two is required.
   */
  username?: string;
  /**
   * The secret holding the proxy username: a secret ID, or `name/<name>`. Setting it needs read
   * permission on that secret. `{instance}` in the secret's value is replaced as it is in
   * `username`.
   */
  usernameSecret?: string;
  /**
   * The secret holding the proxy password: a secret ID, or `name/<name>`. Setting it needs read
   * permission on that secret. Required with `username`. Leave it out, with `usernameSecret`, for
   * a provider that takes only a username.
   */
  passwordSecret?: string;
  /**
   * Exact names or `*.` wildcards, from 1 to 64. Addresses and `host:port` routes are refused.
   *
   * The single entry `*` sends all traffic through the proxy, and only a macOS instance can name
   * such a proxy: every TCP connection its guest opens to a public address goes through the
   * proxy. UDP other than DNS is dropped, DNS lookups still leave from Limrun, and a connection
   * the proxy cannot carry fails instead of leaving directly.
   */
  domains: string[];
}

/** Each field that is present replaces the proxy's value. */
export interface ProxyUpdateParams {
  /**
   * The proxy's address, on the same host as before. Changing it needs read permission on every
   * secret the proxy uses, since that is where they are sent.
   */
  url?: string;
  /** Replaces the username, and a username secret if the proxy had one. */
  username?: string;
  /**
   * A secret ID, or `name/<name>`. Setting it needs read permission on that secret. Replaces the
   * username. Give `username` or `usernameSecret`, not both.
   */
  usernameSecret?: string;
  /** A secret ID, or `name/<name>`. Setting it needs read permission on that secret. */
  passwordSecret?: string;
  /**
   * Replaces the domains. A domain that is added reaches instances created after the change; a
   * domain that is removed stops working for running instances too.
   */
  domains?: string[];
}

export interface ProxyListResponse {
  proxies: Proxy[];
}

export interface ProxyRequestOptions extends RequestOptions {
  /** Defaults to the organization returned by whoami. */
  organizationId?: string;
}

/**
 * Proxies send an instance's chosen domains, or all of a macOS instance's traffic, through a
 * forward proxy of yours. An instance picks one by name in `spec.proxy` at create.
 */
export class Proxies extends APIResource {
  private async collection(
    options: ProxyRequestOptions = {},
  ): Promise<{ path: string; options: RequestOptions }> {
    const { organizationId, ...request } = options;
    let org = organizationId;
    if (!org) {
      const identity = await this._client.get<{
        organization?: { id?: string };
        user?: { defaultOrganization?: { id?: string } };
      }>('/v1/whoami', request);
      org = identity.organization?.id ?? identity.user?.defaultOrganization?.id;
    }
    if (!org) throw new Error('No organization found. Provide organizationId explicitly.');
    return { path: `/v1/organizations/${encodeURIComponent(org)}/proxies`, options: request };
  }

  /** Save a proxy. Duplicate names return 409. */
  async create(body: ProxyCreateParams, options?: ProxyRequestOptions): Promise<Proxy> {
    const collection = await this.collection(options);
    return this._client.post(collection.path, { ...collection.options, body });
  }

  /** List the organization's proxies, with the running instances that named each. */
  async list(options?: ProxyRequestOptions): Promise<ProxyListResponse> {
    const collection = await this.collection(options);
    return this._client.get(collection.path, collection.options);
  }

  /** Replace the given fields of a proxy, by ID. The host of its address cannot change. */
  async update(id: string, body: ProxyUpdateParams, options?: ProxyRequestOptions): Promise<Proxy> {
    const collection = await this.collection(options);
    return this._client.patch(`${collection.path}/${encodeURIComponent(id)}`, {
      ...collection.options,
      body,
    });
  }

  /**
   * Delete a proxy, by ID. Instances that named it lose the sites it carried: their connections
   * fail and never fall back to a direct one.
   */
  async delete(id: string, options?: ProxyRequestOptions): Promise<void> {
    const collection = await this.collection(options);
    await this._client.delete(`${collection.path}/${encodeURIComponent(id)}`, {
      ...collection.options,
      headers: buildHeaders([{ Accept: '*/*' }, collection.options.headers]),
    });
  }
}
