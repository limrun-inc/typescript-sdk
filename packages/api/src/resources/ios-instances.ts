import { APIResource } from '../core/resource';
import { APIPromise } from '../core/api-promise';
import { Items, type ItemsParams, PagePromise } from '../core/pagination';
import { buildHeaders } from '../internal/headers';
import { RequestOptions } from '../internal/request-options';
import { path } from '../internal/utils/path';
import { withResidentialProxy } from '../internal/residential-proxy';
import type { InstanceAdapters, InstanceSidecar, InstanceSidecarStatus } from '../instance-sidecar';
import type {
  IosInstanceSnapshot,
  IosSnapshotConfig,
  IosSnapshotRestoreStatus,
  IosSnapshotSaveStatus,
} from '../ios-snapshot';
import {
  followSnapshotSave,
  type SnapshotSaveFollowOptions,
  type SnapshotSaveFollowResult,
} from '../snapshot-save';

export class IosInstances extends APIResource {
  /**
   * Create an iOS instance
   */
  create(params: IosInstanceCreateParams, options?: RequestOptions): APIPromise<IosInstance> {
    const { reuseIfExists, wait, ...body } = withResidentialProxy(params);
    let request: typeof body = body;
    if (body.spec?.snapshot !== undefined) {
      const { snapshot, deviceState, ...spec } = body.spec;
      if (deviceState !== undefined) {
        throw new Error('Use either spec.snapshot or the legacy spec.deviceState, not both.');
      }
      // The wire field keeps its original name so new clients work with every server.
      request = { ...body, spec: { ...spec, deviceState: snapshot } };
    }
    return this._client
      .post<IosInstance>('/v1/ios_instances', { query: { reuseIfExists, wait }, body: request, ...options })
      ._thenUnwrap(withSnapshotStatus);
  }

  /**
   * List iOS instances
   */
  list(
    query: IosInstanceListParams | null | undefined = {},
    options?: RequestOptions,
  ): PagePromise<IosInstancesItems, IosInstance> {
    return this._client.getAPIList('/v1/ios_instances', Items<IosInstance>, { query, ...options });
  }

  /**
   * Delete iOS instance with given name
   */
  delete(id: string, options?: RequestOptions): APIPromise<void> {
    return this._client.delete(path`/v1/ios_instances/${id}`, {
      ...options,
      headers: buildHeaders([{ Accept: '*/*' }, options?.headers]),
    });
  }

  /** Update a live instance's labels or role using the ETag returned by get().withResponse(). */
  update(id: string, params: IosInstanceUpdateParams, options?: RequestOptions): APIPromise<void> {
    const { ifMatch, ...body } = params;
    return this._client.patch(path`/v1/ios_instances/${id}`, {
      ...options,
      body,
      headers: buildHeaders([options?.headers, { 'If-Match': ifMatch, Accept: '*/*' }]),
    });
  }

  /**
   * Get iOS instance with given ID
   */
  get(id: string, options?: RequestOptions): APIPromise<IosInstance> {
    return this._client
      .get<IosInstance>(path`/v1/ios_instances/${id}`, options)
      ._thenUnwrap(withSnapshotStatus);
  }

  /**
   * Follow the save of the simulator snapshot until it ends. Start before `delete`, and delete once
   * `onOpen` is called, to see every step.
   */
  followSnapshot(id: string, options?: SnapshotSaveFollowOptions): Promise<SnapshotSaveFollowResult> {
    return followSnapshotSave(this._client, 'ios_instances', id, options);
  }
}

/** Adds `status.snapshot`, which the wire calls `deviceState`. */
function withSnapshotStatus(instance: IosInstance): IosInstance {
  return instance.status?.deviceState ?
      { ...instance, status: { ...instance.status, snapshot: instance.status.deviceState } }
    : instance;
}

export type IosInstancesItems = Items<IosInstance>;

export interface IosInstance {
  metadata: IosInstance.Metadata;

  spec: IosInstance.Spec;

  status: IosInstance.Status;
}

export namespace IosInstance {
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
    role?: { permissions: string[] };

    /**
     * After how many minutes of inactivity should the instance be terminated. The
     * timer starts once the instance becomes ready. Example values 1m, 10m, 3h.
     * Default is 3m. Providing "0" uses the organization's default inactivity timeout.
     */
    inactivityTimeout: string;

    /**
     * The region where the instance will be created. If not given, will be decided
     * based on scheduling clues and availability.
     */
    region: string;

    /**
     * After how many minutes should the instance be terminated. Example values 1m,
     * 10m, 3h. Default is "0" which means no hard timeout.
     */
    hardTimeout?: string;

    /**
     * Names a private tunnel, created in the console (Network) or the API, that
     * serves this instance. Creation fails while no connector (`lim tunnel run`)
     * holds it, and the instance becomes ready only after the tunnel attaches.
     */
    tunnel?: string;

    /**
     * The proxy the instance named at create, as recorded then. The instance sends
     * these domains through this proxy for its whole life.
     */
    proxy?: IosInstance.Spec.Proxy;

    /**
     * The simulator's system proxy points at the residential proxy Limrun runs. It
     * then reports no `proxy`: that proxy is not one of the organization's.
     */
    residentialProxy?: boolean;

    /**
     * The country the residential proxy exits in for this instance: the one its
     * create named, or the one chosen for the site it runs on. Absent on any other
     * instance, before the instance is placed, and where no choice is offered.
     */
    proxyCountry?: string;
  }

  export namespace Spec {
    export interface Proxy {
      /**
       * The proxy's ID. A proxy made again under the same name is another proxy.
       */
      id: string;

      name: string;

      /**
       * The proxy's domains when the instance was created.
       */
      domains: Array<string>;
    }
  }

  export interface Status {
    /**
     * A signed token with full control of this instance, the credential its
     * data-plane endpoints accept. Returned only to callers with full control of the
     * instance: a read-only API key or a viewer seat gets records without it.
     */
    token?: string;

    state: 'unknown' | 'creating' | 'assigned' | 'ready' | 'terminating' | 'terminated';

    adapters?: InstanceAdapters;

    apiUrl?: string;

    endpointWebSocketUrl?: string;

    errorMessage?: string;

    mcpUrl?: string;

    sidecar?: InstanceSidecarStatus;

    signedStreamUrl?: string;

    /**
     * A signed token that grants only streaming on this instance: it opens the
     * screen-streaming WebSocket and `adapters.t3code.url`, nothing else, so a browser
     * can hold it while `token` stays on your backend. Create, get and list return it
     * to callers with full control of the instance; get and list only while the
     * instance runs.
     */
    streamToken?: string;

    targetHttpPortUrlPrefix?: string;

    /**
     * How the restore of `spec.snapshot` went, and what the save will do or how it
     * ended. Create and get return it. A terminated instance keeps the outcome of its
     * save; absent then means no save ran or its outcome is unknown.
     */
    snapshot?: IosInstanceSnapshot;

    /** @deprecated Use snapshot instead. */
    deviceState?: IosInstanceSnapshot;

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
  }

  export namespace Status {
    /** @deprecated Use IosInstanceSnapshot instead. */
    export type DeviceState = IosInstanceSnapshot;

    export namespace DeviceState {
      /** @deprecated Use IosSnapshotRestoreStatus instead. */
      export type Restore = IosSnapshotRestoreStatus;
      /** @deprecated Use IosSnapshotSaveStatus instead. */
      export type Save = IosSnapshotSaveStatus;
    }
  }
}

export interface IosInstanceUpdateParams {
  /** Quoted ETag from a live GET. A concurrent change returns HTTP 412. */
  ifMatch: string;
  /** Replaces all customer labels. Use {} to clear them. Omission preserves labels. */
  metadata?: { labels: { [key: string]: string } };
  spec?: {
    /** Replaces saved bindings. Use {} to clear them. */
    envFromSecret?: Record<string, string>;
    role?: {
      /** Replaces the complete list. Use [] to remove delegated permissions. */
      permissions: string[];
    };
  };
}

export interface IosInstanceCreateParams {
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
  metadata?: IosInstanceCreateParams.Metadata;

  /**
   * Body param
   */
  spec?: IosInstanceCreateParams.Spec;
}

export namespace IosInstanceCreateParams {
  export interface Metadata {
    displayName?: string;

    labels?: { [key: string]: string };
  }

  export interface Spec {
    /** Inline instance role. Omit for the organization's compatibility default. */
    /** Environment variable names mapped to secret TIDs or name/<exact-name> targets. */
    envFromSecret?: Record<string, string>;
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
     * Simulator snapshot to restore at creation and save at termination. Omitted means
     * the simulator starts clean and saves nothing.
     */
    snapshot?: IosSnapshotConfig;

    /** @deprecated Use snapshot instead. */
    deviceState?: IosSnapshotConfig;

    /**
     * Keeps this app in the foreground after it is first observed there. This does not
     * launch the app when the simulator starts. Once armed, closing or backgrounding
     * the app causes it to be brought back to the foreground.
     */
    forceBundleId?: string;

    /**
     * After how many minutes should the instance be terminated. Example values 1m,
     * 10m, 3h. Default is "0" which means no hard timeout.
     */
    hardTimeout?: string;

    /**
     * After how many minutes of inactivity should the instance be terminated. The
     * timer starts once the instance becomes ready. Example values 1m, 10m, 3h.
     * Default is 3m. Providing "0" uses the organization's default inactivity timeout.
     */
    inactivityTimeout?: string;

    initialAssets?: Array<Spec.InitialAsset>;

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
     * The Apple Simulator model. iphone-se is an iPhone SE (3rd generation) and
     * iphone-17e an iPhone 17e, for testing smaller screens. For large App Store
     * screenshots, choose iphone-16-pro-max or ipad-pro-13. iPhone Duo requires
     * Xcode 27.1. See the OSVersion clue for the iOS versions each model runs.
     * Default is iphone.
     */
    model?:
      | 'iphone'
      | 'iphone-se'
      | 'iphone-17e'
      | 'iphone-16-pro-max'
      | 'ipad-pro-13'
      | 'iphone-duo'
      | 'ipad'
      | 'watch';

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
     * Names the device cannot resolve, so its apps and browser never reach them.
     * Each entry is an exact name, or a `*.` wildcard that covers every subdomain
     * but not the name itself: blocking a whole site takes both `example.com` and
     * `*.example.com`. The list is in force before the instance becomes ready;
     * change it later with the instance client's `setBlockedDomains`.
     */
    blockedDomains?: Array<string>;

    /**
     * Names a private tunnel, created in the console (Network) or the API, that
     * serves this instance. Creation fails while no connector (`lim tunnel run`)
     * holds it, and the instance becomes ready only after the tunnel attaches.
     */
    tunnel?: string;

    /**
     * Name of one of the organization's proxies, created in the console (Network),
     * with `client.proxies.create` or with `lim proxy create`. The simulator's system
     * HTTP and HTTPS proxy points at it before the instance turns ready and for its
     * whole life. Safari and every app that follows the system proxy send the proxy's
     * domains through it; a request for one of them fails if the proxy cannot carry
     * it, and never falls back to a direct connection. Everything else leaves as
     * usual, traffic that ignores the system proxy included. Domains added to the
     * proxy later apply to new instances only. A proxy that takes all traffic
     * carries every request that follows the system proxy. Not on watch simulators.
     * An instance takes a proxy or a tunnel, not both.
     */
    proxy?: string;

    /**
     * Point the simulator's system HTTP and HTTPS proxy at a residential proxy that
     * Limrun runs, before the instance turns ready and for its whole life, so sites
     * see a residential address instead of a datacenter one. Safari and every app
     * that follows the system proxy leave through it; a request fails if the proxy
     * cannot carry it, and never falls back to a direct connection. Traffic that
     * ignores the system proxy, such as raw sockets, UDP and an app that sets its
     * own proxy configuration, leaves as usual. While it is on, `lim ios proxy set`
     * and `clear` are refused. Limrun enables this per organization; elsewhere the
     * create is refused. It cannot be combined with `proxy` or `tunnel`.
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
     * HTTP headers the instance adds, next to `Limrun-Instance-Id`, to every inspected
     * request it sends through a tunnel, so a service behind one shared tunnel can tell
     * instances apart. The network capture shows them, so do not put secrets here.
     */
    tunnelHeaders?: { [name: string]: string };

    /**
     * Headers every inspected tunnel request carries, read from the organization's
     * secrets instead of given as values: header names mapped to secret TIDs or
     * `name/<exact-name>`. The instance reads each secret with its own role's
     * permissions when it starts and keeps the value in memory; Limrun APIs never
     * receive it. Together with `tunnelHeaders`, at most 16.
     */
    tunnelHeadersFromSecret?: { [name: string]: string };

    /** Servers to run next to the instance. */
    sidecar?: InstanceSidecar;
  }

  export namespace Spec {
    /** @deprecated Use IosSnapshotConfig instead. */
    export type DeviceState = IosSnapshotConfig;

    export interface Clue {
      kind: 'ClientIP' | 'ClientLocation' | 'OSVersion';

      clientIp?: string;

      /**
       * Required for ClientLocation. Both coordinates must be finite and within their
       * ranges. This location takes precedence over ClientIP.
       */
      clientLocation?: Clue.ClientLocation;

      /**
       * The major version of iOS, "26" or "27". iphone and ipad run both; iphone-se,
       * iphone-17e, iphone-duo, iphone-16-pro-max and ipad-pro-13 run 27; watch runs 26.
       * Default is 26, or 27 on the models that run only 27.
       */
      osVersion?: string;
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

    export interface InitialAsset {
      kind: 'App' | 'Keychain';

      source: 'URL' | 'AssetName' | 'AssetID';

      assetId?: string;

      assetName?: string;

      /**
       * Launch mode specifies how to launch the app after installation.
       */
      launchMode?: 'ForegroundIfRunning' | 'RelaunchIfRunning';

      url?: string;
    }
  }
}

export interface IosInstanceListParams extends ItemsParams {
  /**
   * Labels filter to apply to instances to return. Expects a comma-separated list of
   * key=value pairs (e.g., env=prod,region=us-west).
   */
  labelSelector?: string;

  /**
   * Region where the instance is scheduled on.
   */
  region?: string;

  /**
   * State filter to apply to Android instances to return. Each comma-separated state
   * will be used as part of an OR clause, e.g. "assigned,ready" will return all
   * instances that are either assigned or ready.
   *
   * Valid states: creating, assigned, ready, terminated, unknown
   */
  state?: string;
}

export declare namespace IosInstances {
  export {
    type IosInstance as IosInstance,
    type IosInstancesItems as IosInstancesItems,
    type IosInstanceUpdateParams as IosInstanceUpdateParams,
    type IosInstanceCreateParams as IosInstanceCreateParams,
    type IosInstanceListParams as IosInstanceListParams,
  };
}
