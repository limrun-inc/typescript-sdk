import { APIResource } from '../core/resource';
import { APIPromise } from '../core/api-promise';
import { Items, type ItemsParams, PagePromise } from '../core/pagination';
import { buildHeaders } from '../internal/headers';
import { RequestOptions } from '../internal/request-options';
import { path } from '../internal/utils/path';

export class XcodeInstances extends APIResource {
  /**
   * Create an Xcode instance
   */
  create(params: XcodeInstanceCreateParams, options?: RequestOptions): APIPromise<XcodeInstance> {
    const { reuseIfExists, wait, ...body } = params;
    return this._client.post('/v1/xcode_instances', { query: { reuseIfExists, wait }, body, ...options });
  }

  /**
   * List Xcode instances
   */
  list(
    query: XcodeInstanceListParams | null | undefined = {},
    options?: RequestOptions,
  ): PagePromise<XcodeInstancesItems, XcodeInstance> {
    return this._client.getAPIList('/v1/xcode_instances', Items<XcodeInstance>, { query, ...options });
  }

  /**
   * Delete Xcode instance with given name
   */
  delete(id: string, options?: RequestOptions): APIPromise<void> {
    return this._client.delete(path`/v1/xcode_instances/${id}`, {
      ...options,
      headers: buildHeaders([{ Accept: '*/*' }, options?.headers]),
    });
  }

  /** Update a live instance's labels or role using the ETag returned by get().withResponse(). */
  update(id: string, params: XcodeInstanceUpdateParams, options?: RequestOptions): APIPromise<void> {
    const { ifMatch, ...body } = params;
    return this._client.patch(path`/v1/xcode_instances/${id}`, {
      ...options,
      body,
      headers: buildHeaders([options?.headers, { 'If-Match': ifMatch, Accept: '*/*' }]),
    });
  }

  /**
   * Get Xcode instance with given ID
   */
  get(id: string, options?: RequestOptions): APIPromise<XcodeInstance> {
    return this._client.get(path`/v1/xcode_instances/${id}`, options);
  }
}

export type XcodeInstancesItems = Items<XcodeInstance>;

export interface XcodeInstance {
  metadata: XcodeInstance.Metadata;

  spec: XcodeInstance.Spec;

  status: XcodeInstance.Status;
}

export namespace XcodeInstance {
  export interface Metadata {
    id: string;

    createdAt: string;

    organizationId: string;

    displayName?: string;

    labels?: { [key: string]: string };

    /**
     * Immutable name that works like a folder path. Absent for an instance created
     * before names existed.
     */
    name?: string;

    terminatedAt?: string;

    /**
     * When the deletion started, while the instance is terminating. For a deletion
     * requested while the region was unavailable it is also the billing cutoff, and it
     * stays after the instance is terminated.
     */
    terminatingAt?: string;
  }

  export interface Spec {
    /** Current effective permissions. Present on live GETs; historical records may omit it. */
    /** Environment variable names mapped to secret TIDs or name/<exact-name> targets. */
    envFromSecret?: Record<string, string>;
    fileFromSecret?: Record<string, string>;
    role?: { permissions: string[] };

    inactivityTimeout: string;

    region: string;

    hardTimeout?: string;

    /** The private tunnel the instance named at create. */
    tunnel?: string;
  }

  export interface Status {
    /**
     * A signed token with full control of this instance, the credential its
     * data-plane endpoints accept. Returned only to callers with full control of the
     * instance: a read-only API key or a viewer seat gets records without it.
     */
    token?: string;

    state: 'unknown' | 'creating' | 'assigned' | 'ready' | 'terminating' | 'terminated';

    apiUrl?: string;

    errorMessage?: string;

    /**
     * Machine-readable reason for instance termination. Present when state is
     * "terminating" or "terminated". New values may be added over time, so treat any
     * unrecognized value as "Unknown". Known values:
     *
     * - "UserRequested": terminated by a delete request to the API.
     * - "InactivityTimeout": the timeout given in spec.inactivityTimeout elapsed.
     * - "HardTimeout": the timeout given in spec.hardTimeout elapsed.
     * - "CapacityTimeout": no instance was free when it was created, and none freed
     *   up before its wait for capacity ended.
     * - "Unknown": terminated for a cause the platform did not attribute, including
     *   instances that failed to get ready during creation. See errorMessage for
     *   details when available.
     */
    terminationReason?: string;
  }
}

export interface XcodeInstanceUpdateParams {
  /** Quoted ETag from a live GET. A concurrent change returns HTTP 412. */
  ifMatch: string;
  /** Replaces all customer labels. Use {} to clear them. Omission preserves labels. */
  metadata?: { labels: { [key: string]: string } };
  spec?: {
    /** Replaces saved bindings. Use {} to clear them. */
    envFromSecret?: Record<string, string>;
    fileFromSecret?: Record<string, string>;
    role?: {
      /** Replaces the complete list. Use [] to remove delegated permissions. */
      permissions: string[];
    };
  };
}

export interface XcodeInstanceCreateParams {
  /**
   * Query param: If there is another instance with given labels and region, return
   * that one instead of creating a new instance.
   */
  reuseIfExists?: boolean;

  /**
   * Query param: Return after the instance is ready to connect.
   */
  wait?: boolean;

  /**
   * Body param
   */
  metadata?: XcodeInstanceCreateParams.Metadata;

  /**
   * Body param
   */
  spec?: XcodeInstanceCreateParams.Spec;
}

export namespace XcodeInstanceCreateParams {
  export interface Metadata {
    displayName?: string;

    labels?: { [key: string]: string };

    /**
     * Immutable name that works like a folder path, for example u/u123/preview. A
     * permission can target the name or a folder it lies in. Without one, the
     * instance is named after its ID inside the caller's default folder.
     */
    name?: string;
  }

  export interface Spec {
    /** Inline instance role. Omit for the organization's compatibility default. */
    /** Environment variable names mapped to secret TIDs or name/<exact-name> targets. */
    envFromSecret?: Record<string, string>;
    fileFromSecret?: Record<string, string>;
    role?: {
      /** Asset permissions delegated by the creator. An empty array grants nothing. */
      permissions: Array<string>;
    };

    /**
     * ClientLocation takes precedence over ClientIP regardless of clue order. Without
     * either clue, routing uses Cloudflare visitor coordinates, then its client IP.
     */
    clues?: Array<Spec.Clue>;

    /**
     * After how many minutes should the instance be terminated. Example values 1m,
     * 10m, 3h. Default is "0" which means no hard timeout.
     */
    hardTimeout?: string;

    /**
     * After how many minutes of inactivity should the instance be terminated. The
     * timer starts once the instance becomes ready. Example values 1m, 10m, 3h.
     * Default is 5m. Providing "0" uses the organization's default inactivity timeout.
     */
    inactivityTimeout?: string;

    /**
     * Restricts scheduling to regions in the given jurisdiction. Unlike region, this
     * is a hard constraint: the request never overflows to a region outside the
     * jurisdiction and fails when no region in the jurisdiction has capacity. A region
     * belongs to a jurisdiction when its name starts with the jurisdiction prefix,
     * e.g. "eu-north1" is in "eu". A region preference pointing outside the
     * jurisdiction is ignored.
     */
    jurisdiction?: 'us' | 'eu';

    /**
     * Where the instance will be created. If not given, the region is decided based on
     * scheduling clues (client location or IP) and availability.
     *
     * A region is a preference, not a hard pin: the request always overflows to every
     * other available region, ordered by proximity, when the preferred ones are full.
     *
     * Accepted values:
     *
     * - A specific region name (e.g. "us-west1"). It is tried first, then the
     *   remaining regions in order of proximity to it. Location clues are ignored
     *   when a specific region is given.
     * - A region group name (e.g. "us", "eu"). Its member regions are tried first in
     *   their listed order, then the remaining regions by proximity to the first
     *   member.
     * - A pipe-separated, ordered list of regions (e.g. "us-east1|us-west1"). Those
     *   are tried first in the given order, then the remaining regions by proximity to
     *   the first.
     */
    region?: string;

    /**
     * Names a private tunnel, created in the console (Network) or the API, that
     * serves this instance. Creation fails while no connector (`lim tunnel run`)
     * holds it, and the instance becomes ready only after the tunnel attaches.
     * Builds and commands reach the tunnel's hosts through an HTTP proxy that
     * HTTP_PROXY and HTTPS_PROXY name, which git over HTTP(S), Swift packages,
     * CocoaPods and curl use. Downloads through URLSession, such as Swift package
     * binary targets and registries, git over SSH and other raw TCP do not.
     */
    tunnel?: string;
  }

  export namespace Spec {
    export interface Clue {
      kind: 'ClientIP' | 'ClientLocation';

      clientIp?: string;

      /**
       * Required for ClientLocation. Both coordinates must be finite and within their
       * ranges. This location takes precedence over ClientIP.
       */
      clientLocation?: Clue.ClientLocation;
    }

    export namespace Clue {
      export interface ClientLocation {
        /**
         * Latitude in decimal degrees, from -90 to 90 inclusive. Zero is valid.
         */
        latitude: number;

        /**
         * Longitude in decimal degrees, from -180 to 180 inclusive. Zero is valid.
         */
        longitude: number;
      }
    }
  }
}

export interface XcodeInstanceListParams extends ItemsParams {
  /**
   * Labels filter to apply to instances to return. Expects a comma-separated list of
   * key=value pairs (e.g., env=prod,region=us-west).
   */
  labelSelector?: string;

  /**
   * State filter to apply to Xcode instances to return. Each comma-separated state
   * will be used as part of an OR clause, e.g. "assigned,ready" will return all
   * instances that are either assigned or ready.
   *
   * Valid states: creating, assigned, ready, terminated, unknown
   */
  state?: string;
}

export declare namespace XcodeInstances {
  export {
    type XcodeInstance as XcodeInstance,
    type XcodeInstancesItems as XcodeInstancesItems,
    type XcodeInstanceUpdateParams as XcodeInstanceUpdateParams,
    type XcodeInstanceCreateParams as XcodeInstanceCreateParams,
    type XcodeInstanceListParams as XcodeInstanceListParams,
  };
}
