import { APIResource } from '../core/resource';
import { APIPromise } from '../core/api-promise';
import { Items, type ItemsParams, PagePromise } from '../core/pagination';
import { buildHeaders } from '../internal/headers';
import { RequestOptions } from '../internal/request-options';
import { path } from '../internal/utils/path';
import { withResidentialProxy } from '../internal/residential-proxy';
import {
  followSnapshotSave,
  type InstanceSnapshotSave,
  type SnapshotSaveFollowOptions,
  type SnapshotSaveFollowResult,
} from '../snapshot-save';

/** A Windows virtual machine, streamed to the browser like a simulator. */
export class WindowsInstances extends APIResource {
  /**
   * Create a Windows instance
   */
  create(params: WindowsInstanceCreateParams, options?: RequestOptions): APIPromise<WindowsInstance> {
    const { reuseIfExists, wait, ...body } = withResidentialProxy(params);
    return this._client.post('/v1/windows_instances', { query: { reuseIfExists, wait }, body, ...options });
  }

  /**
   * List Windows instances
   */
  list(
    query: WindowsInstanceListParams | null | undefined = {},
    options?: RequestOptions,
  ): PagePromise<WindowsInstancesItems, WindowsInstance> {
    return this._client.getAPIList('/v1/windows_instances', Items<WindowsInstance>, { query, ...options });
  }

  /**
   * Delete Windows instance with given ID
   */
  delete(id: string, options?: RequestOptions): APIPromise<void> {
    return this._client.delete(path`/v1/windows_instances/${id}`, {
      ...options,
      headers: buildHeaders([{ Accept: '*/*' }, options?.headers]),
    });
  }

  /** Update a live instance's labels or role using the ETag returned by get().withResponse(). */
  update(id: string, params: WindowsInstanceUpdateParams, options?: RequestOptions): APIPromise<void> {
    const { ifMatch, ...body } = params;
    return this._client.patch(path`/v1/windows_instances/${id}`, {
      ...options,
      body,
      headers: buildHeaders([options?.headers, { 'If-Match': ifMatch, Accept: '*/*' }]),
    });
  }

  /**
   * Get Windows instance with given ID
   */
  get(id: string, options?: RequestOptions): APIPromise<WindowsInstance> {
    return this._client.get(path`/v1/windows_instances/${id}`, options);
  }

  /** How far the save of the disk snapshot got. Empty until the instance is deleted. */
  getSnapshot(id: string, options?: RequestOptions): APIPromise<InstanceSnapshotSave> {
    return this._client.get(path`/v1/windows_instances/${id}/snapshot`, options);
  }

  /**
   * Follow the save of the disk snapshot until it ends. Start before `delete`, and delete once `onOpen`
   * is called, to see every step.
   */
  followSnapshot(id: string, options?: SnapshotSaveFollowOptions): Promise<SnapshotSaveFollowResult> {
    return followSnapshotSave(this._client, 'windows_instances', id, options);
  }
}

export type WindowsInstancesItems = Items<WindowsInstance>;

export interface WindowsInstance {
  metadata: WindowsInstance.Metadata;

  spec: WindowsInstance.Spec;

  status: WindowsInstance.Status;
}

export namespace WindowsInstance {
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

    /** Time of the controller's termination event. Physical cleanup may follow. */
    terminatedAt?: string;

    /**
     * When the deletion started, while the instance is terminating. For a deletion
     * requested while the region was unavailable it is also the billing cutoff, and it
     * stays after the instance is terminated.
     */
    terminatingAt?: string;
  }

  export interface Spec {
    inactivityTimeout: string;

    /**
     * The proxy the instance named at create, as recorded then. The instance sends
     * these domains through this proxy for its whole life.
     */
    proxy?: { id: string; name: string; domains: Array<string> };

    /**
     * The instance sends its traffic through the residential proxy Limrun runs. It
     * then reports no `proxy`: that proxy is not one of the organization's.
     */
    residentialProxy?: boolean;

    /**
     * The country the residential proxy exits in for this instance: the one its
     * create named, or the one chosen for the site it runs on. Absent on any other
     * instance, before the instance is placed, and where no choice is offered.
     */
    proxyCountry?: string;

    region: string;

    /** Maximum runtime regardless of activity. */
    hardTimeout?: string;

    /** Current effective permissions. Present on live GETs; historical records may omit it. */
    role?: { permissions: string[] };
  }

  export interface Status {
    state: 'unknown' | 'creating' | 'assigned' | 'ready' | 'terminating' | 'terminated';

    apiUrl?: string;

    /** The screen-streaming WebSocket. Pass it to RemoteControl from @limrun/ui. */
    endpointWebSocketUrl?: string;

    errorMessage?: string;

    /**
     * A control token for this instance. Grants runtime access and reads, but cannot
     * create, update, or delete instance records.
     */
    token?: string;

    /**
     * A signed token that grants only streaming on this instance: it opens the
     * screen-streaming WebSocket and nothing else, so a browser can hold it while
     * `token` stays on your backend. Create, get and list return it to callers with
     * full control of the instance; get and list only while the instance runs.
     */
    streamToken?: string;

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
     * - "ProxyFailed": the proxy failed to start. See errorMessage.
     * - "Unknown": terminated for a cause the platform did not attribute, including
     *   instances that failed to get ready during creation. See errorMessage for
     *   details when available.
     */
    terminationReason?: string;

    /**
     * The disk snapshot save the instance runs when it terminates, under the key a client gave
     * `restoreSnapshot`. Absent until the instance is deleted.
     */
    snapshot?: InstanceSnapshotSave;
  }
}

export interface WindowsInstanceUpdateParams {
  /** Quoted ETag from a live GET. A concurrent change returns HTTP 412. */
  ifMatch: string;
  /** Replaces all customer labels. Use {} to clear them. Omission preserves labels. */
  metadata?: { labels: { [key: string]: string } };
  spec?: {
    role?: {
      /** Replaces the complete list. Use [] to remove delegated permissions. */
      permissions: string[];
    };
  };
}

export interface WindowsInstanceCreateParams {
  /**
   * Query param: Return a running instance instead of creating a new one when the
   * request names it, by metadata.name, by exactly equal metadata.labels, or both.
   * Reusing it requires control permission on that instance.
   */
  reuseIfExists?: boolean;

  /**
   * Query param: Return after the instance is ready to connect.
   */
  wait?: boolean;

  /**
   * Body param
   */
  metadata?: WindowsInstanceCreateParams.Metadata;

  /**
   * Body param
   */
  spec?: WindowsInstanceCreateParams.Spec;
}

export namespace WindowsInstanceCreateParams {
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
    /**
     * ClientLocation takes precedence over ClientIP regardless of clue order. Without
     * either clue, routing uses the location the request came from, then its IP address.
     */
    clues?: Array<Spec.Clue>;

    /**
     * Maximum runtime regardless of activity. Omit to use the organization's Windows
     * default. Set to "0" to disable the hard timeout.
     */
    hardTimeout?: string;

    /**
     * After how long without input or API calls the instance is terminated, counted
     * from when it becomes ready. Example values 1m, 10m, 3h. Omitting it, or passing
     * a non-positive duration, uses the organization's Windows default.
     */
    inactivityTimeout?: string;

    /**
     * Name of one of the organization's proxies, created in the console (Network),
     * with `client.proxies.create` or with `lim proxy create`. The instance sends the
     * proxy's domains through it for its whole life and everything else as usual, or
     * everything through a proxy that takes all traffic. A connection the proxy
     * should carry fails if it cannot, and never falls back to a direct one. Domains
     * added to the proxy later apply to new instances only.
     */
    proxy?: string;

    /**
     * Send the guest's traffic through a residential proxy that Limrun runs, so sites
     * see a residential address instead of a datacenter one. Every TCP connection it
     * opens to a public IPv4 address goes through the proxy for the instance's whole
     * life. DNS lookups still leave from Limrun, other UDP is dropped and there is no
     * IPv6. If the proxy cannot carry a connection it fails, and never falls back to
     * a direct one. Limrun enables this per organization; elsewhere the create is
     * refused. It cannot be combined with `proxy`.
     *
     * The request carries it as `proxy: 'limrun/residential'`, which an API that
     * predates the residential proxy refuses instead of ignoring.
     */
    residentialProxy?: boolean;

    /**
     * The country the residential proxy exits in, as an uppercase ISO 3166-1
     * alpha-2 code such as `DE`. Only with `residentialProxy`. Leave it out for the
     * country closest to the hardware the instance is placed on. A country that is
     * not offered where the instance runs is refused, never replaced by another;
     * the instance reports the effective one as `spec.proxyCountry`.
     */
    proxyCountry?: string;

    /**
     * Restricts scheduling to regions in the given jurisdiction. Unlike region, this
     * is a hard constraint: the request never overflows to a region outside the
     * jurisdiction and fails when no region in the jurisdiction has capacity.
     */
    jurisdiction?: 'us' | 'eu';

    /**
     * @deprecated A region is only a preference, not a hard pin; use jurisdiction to
     * constrain where the instance runs.
     */
    region?: string;

    /** Inline instance role. Omit for the organization's compatibility default. */
    role?: {
      /** Asset permissions delegated by the creator. An empty array grants nothing. */
      permissions: Array<string>;
    };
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

export interface WindowsInstanceListParams extends ItemsParams {
  /**
   * Labels filter to apply to instances to return. Expects a comma-separated list of
   * key=value pairs (e.g., env=prod,region=us-west).
   */
  labelSelector?: string;

  /**
   * State filter to apply to Windows instances to return. Each comma-separated state
   * will be used as part of an OR clause, e.g. "assigned,ready" will return all
   * instances that are either assigned or ready.
   *
   * Valid states: creating, assigned, ready, terminating, terminated, unknown
   */
  state?: string;
}

export declare namespace WindowsInstances {
  export {
    type WindowsInstance as WindowsInstance,
    type WindowsInstancesItems as WindowsInstancesItems,
    type WindowsInstanceUpdateParams as WindowsInstanceUpdateParams,
    type WindowsInstanceCreateParams as WindowsInstanceCreateParams,
    type WindowsInstanceListParams as WindowsInstanceListParams,
  };
}
