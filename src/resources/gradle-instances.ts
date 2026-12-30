import { APIResource } from '../core/resource';
import { APIPromise } from '../core/api-promise';
import { Items, type ItemsParams, PagePromise } from '../core/pagination';
import { buildHeaders } from '../internal/headers';
import { RequestOptions } from '../internal/request-options';
import { path } from '../internal/utils/path';
import {
  followGradleSnapshot,
  type GradleInstanceSnapshot,
  type GradleSnapshotConfig,
  type GradleSnapshotFollowOptions,
  type GradleSnapshotFollowResult,
} from '../gradle-snapshot';

export class GradleInstances extends APIResource {
  /**
   * Create a gradle instance
   */
  create(params: GradleInstanceCreateParams, options?: RequestOptions): APIPromise<GradleInstance> {
    const { reuseIfExists, wait, ...body } = params;
    return this._client.post('/v1/gradle_instances', { query: { reuseIfExists, wait }, body, ...options });
  }

  /**
   * List gradle instances
   */
  list(
    query: GradleInstanceListParams | null | undefined = {},
    options?: RequestOptions,
  ): PagePromise<GradleInstancesItems, GradleInstance> {
    return this._client.getAPIList('/v1/gradle_instances', Items<GradleInstance>, { query, ...options });
  }

  /**
   * Delete gradle instance with given name
   */
  delete(id: string, options?: RequestOptions): APIPromise<void> {
    return this._client.delete(path`/v1/gradle_instances/${id}`, {
      ...options,
      headers: buildHeaders([{ Accept: '*/*' }, options?.headers]),
    });
  }

  /** Update a live instance's labels or role using the ETag returned by get().withResponse(). */
  update(id: string, params: GradleInstanceUpdateParams, options?: RequestOptions): APIPromise<void> {
    const { ifMatch, ...body } = params;
    return this._client.patch(path`/v1/gradle_instances/${id}`, {
      ...options,
      body,
      headers: buildHeaders([options?.headers, { 'If-Match': ifMatch, Accept: '*/*' }]),
    });
  }

  /**
   * Get gradle instance with given ID
   */
  get(id: string, options?: RequestOptions): APIPromise<GradleInstance> {
    return this._client.get(path`/v1/gradle_instances/${id}`, options);
  }

  /** Current disk snapshot configuration and status, including a save still running at termination. */
  getSnapshot(id: string, options?: RequestOptions): APIPromise<GradleInstanceSnapshot> {
    return this._client.get(path`/v1/gradle_instances/${id}/snapshot`, options);
  }

  /**
   * Set the key the instance saves under at termination. Set once: binding the same key again is
   * accepted, a different one is rejected. Works on an instance created without a snapshot.
   */
  bindSnapshotKey(id: string, key: string, options?: RequestOptions): APIPromise<GradleInstanceSnapshot> {
    return this._client.put(path`/v1/gradle_instances/${id}/snapshot`, { body: { key }, ...options });
  }

  /** Follow the disk snapshot restore or save until it reaches a terminal phase. */
  followSnapshot(id: string, options?: GradleSnapshotFollowOptions): Promise<GradleSnapshotFollowResult> {
    return followGradleSnapshot(
      {
        baseURL: this._client.baseURL,
        instanceId: id,
        // Resolved per connection, so federated and workload credentials refresh on reconnect.
        getHeaders: async () => {
          const { req } = await this._client.buildRequest({
            method: 'get',
            path: path`/v1/gradle_instances/${id}/snapshot`,
          });
          return req.headers;
        },
      },
      options,
    );
  }
}

export type GradleInstancesItems = Items<GradleInstance>;

export interface GradleInstance {
  metadata: GradleInstance.Metadata;

  spec: GradleInstance.Spec;

  status: GradleInstance.Status;
}

export namespace GradleInstance {
  export interface Metadata {
    id: string;

    createdAt: string;

    organizationId: string;

    displayName?: string;

    labels?: { [key: string]: string };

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

    snapshot?: GradleSnapshotConfig;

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

    /** What happened to the instance's disk snapshot. getSnapshot() has the full status. */
    snapshot?: {
      /** The snapshot key the instance restores from. Absent when it starts cold. */
      restoreKey?: string;
      /** The save requested at termination. Absent until the instance is deleted. */
      save?: { phase: string; reason?: string; message?: string };
    };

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

export interface GradleInstanceUpdateParams {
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

export interface GradleInstanceCreateParams {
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
  metadata?: GradleInstanceCreateParams.Metadata;

  /**
   * Body param
   */
  spec?: GradleInstanceCreateParams.Spec;
}

export namespace GradleInstanceCreateParams {
  export interface Metadata {
    displayName?: string;

    labels?: { [key: string]: string };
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
     * After how many minutes of inactivity should the instance be terminated. Example
     * values 1m, 10m, 3h. Default is 5m.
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
     * Disk snapshot to restore after assignment and save at termination. Omitted means an
     * ordinary instance that restores and saves nothing.
     */
    snapshot?: GradleSnapshotConfig;

    /**
     * Names a private tunnel, created in the console (Network) or the API, that
     * serves this instance. Creation fails while no connector (`lim tunnel run`)
     * holds it, and the instance becomes ready only after the tunnel attaches.
     * Builds and commands reach the tunnel's hosts through an HTTP proxy that
     * their environment and Gradle's JVM proxy properties name.
     */
    tunnel?: string;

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

export interface GradleInstanceListParams extends ItemsParams {
  /**
   * Labels filter to apply to instances to return. Expects a comma-separated list of
   * key=value pairs (e.g., env=prod,region=us-west).
   */
  labelSelector?: string;

  /**
   * State filter to apply to gradle instances to return. Each comma-separated state
   * will be used as part of an OR clause, e.g. "assigned,ready" will return all
   * instances that are either assigned or ready.
   *
   * Valid states: creating, assigned, ready, terminated, unknown
   */
  state?: string;
}

export declare namespace GradleInstances {
  export {
    type GradleInstance as GradleInstance,
    type GradleInstancesItems as GradleInstancesItems,
    type GradleInstanceUpdateParams as GradleInstanceUpdateParams,
    type GradleInstanceCreateParams as GradleInstanceCreateParams,
    type GradleInstanceListParams as GradleInstanceListParams,
  };
}
