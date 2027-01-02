import { APIResource } from '../core/resource';
import { APIPromise } from '../core/api-promise';
import { Items, type ItemsParams, PagePromise } from '../core/pagination';
import { buildHeaders } from '../internal/headers';
import { RequestOptions } from '../internal/request-options';
import { path } from '../internal/utils/path';
import {
  followSnapshotSave,
  type InstanceSnapshotSave,
  type SnapshotSaveFollowOptions,
  type SnapshotSaveFollowResult,
} from '../snapshot-save';
import { withStealth } from '../internal/chrome-stealth';
import { withResidentialProxy } from '../internal/residential-proxy';

/**
 * One Chrome browser on Linux. Scripts drive it through the DevTools protocol at
 * `<status.apiUrl>/cdp`, and people watch and control it through RemoteControl from @limrun/ui.
 */
export class ChromeInstances extends APIResource {
  /**
   * Create a Chrome instance
   */
  create(params: ChromeInstanceCreateParams, options?: RequestOptions): APIPromise<ChromeInstance> {
    const { reuseIfExists, wait, ...body } = withResidentialProxy(withStealth(params));
    return this._client.post('/v1/chrome_instances', {
      query: { reuseIfExists, wait },
      body,
      ...options,
    });
  }

  /**
   * List Chrome instances
   */
  list(
    query: ChromeInstanceListParams | null | undefined = {},
    options?: RequestOptions,
  ): PagePromise<ChromeInstancesItems, ChromeInstance> {
    return this._client.getAPIList('/v1/chrome_instances', Items<ChromeInstance>, {
      query,
      ...options,
    });
  }

  /**
   * Delete Chrome instance with given ID
   */
  delete(id: string, options?: RequestOptions): APIPromise<void> {
    return this._client.delete(path`/v1/chrome_instances/${id}`, {
      ...options,
      headers: buildHeaders([{ Accept: '*/*' }, options?.headers]),
    });
  }

  /** Update a live instance's labels or role using the ETag returned by get().withResponse(). */
  update(id: string, params: ChromeInstanceUpdateParams, options?: RequestOptions): APIPromise<void> {
    const { ifMatch, ...body } = params;
    return this._client.patch(path`/v1/chrome_instances/${id}`, {
      ...options,
      body,
      headers: buildHeaders([options?.headers, { 'If-Match': ifMatch, Accept: '*/*' }]),
    });
  }

  /**
   * Get Chrome instance with given ID
   */
  get(id: string, options?: RequestOptions): APIPromise<ChromeInstance> {
    return this._client.get(path`/v1/chrome_instances/${id}`, options);
  }

  /** How far the save of the browser profile got. Empty until the instance is deleted. */
  getSnapshot(id: string, options?: RequestOptions): APIPromise<InstanceSnapshotSave> {
    return this._client.get(path`/v1/chrome_instances/${id}/snapshot`, options);
  }

  /**
   * Follow the save of the browser profile until it ends. Start before `delete`, and delete once `onOpen`
   * is called, to see every step.
   */
  followSnapshot(id: string, options?: SnapshotSaveFollowOptions): Promise<SnapshotSaveFollowResult> {
    return followSnapshotSave(this._client, 'chrome_instances', id, options);
  }
}

export type ChromeInstancesItems = Items<ChromeInstance>;

export interface ChromeInstance {
  metadata: ChromeInstance.Metadata;

  spec: ChromeInstance.Spec;

  status: ChromeInstance.Status;
}

export namespace ChromeInstance {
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

    region: string;

    /** Maximum runtime regardless of activity. */
    hardTimeout?: string;

    /** Current effective permissions. Present on live GETs; historical records may omit it. */
    role?: { permissions: string[] };

    /** The private tunnel the instance named at create. */
    tunnel?: string;

    /**
     * The proxy the instance named at create, as recorded then. The browser sends
     * these domains through this proxy for its whole life.
     */
    proxy?: Spec.Proxy;

    /**
     * The browser sends its traffic through the residential proxy Limrun runs. It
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
       * The proxy's domains when the instance was created, or `*` for all traffic.
       */
      domains: Array<string>;
    }
  }

  export interface Status {
    state: 'unknown' | 'creating' | 'assigned' | 'ready' | 'terminating' | 'terminated';

    /**
     * Base URL of the instance's API. The browser's DevTools protocol is a WebSocket at
     * `<apiUrl>/cdp`, which takes `token` as a Bearer Authorization header.
     */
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
     * The profile save the instance runs when it terminates, under spec.snapshot.key.
     * Absent until the instance is deleted.
     */
    snapshot?: InstanceSnapshotSave;
  }
}

export interface ChromeInstanceUpdateParams {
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

export interface ChromeInstanceCreateParams {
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
  metadata?: ChromeInstanceCreateParams.Metadata;

  /**
   * Body param
   */
  spec?: ChromeInstanceCreateParams.Spec;
}

export namespace ChromeInstanceCreateParams {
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
     * Names the browser cannot reach, for pages and everything they load. Each entry
     * is an exact name, or a `*.` wildcard that covers every subdomain but not the
     * name itself: blocking a whole site takes both `example.com` and
     * `*.example.com`. The list is in force before the instance becomes ready; change
     * it later with the instance client's `setBlockedDomains`. A DevTools script cannot
     * give a browser context a proxy of its own while names are blocked.
     */
    blockedDomains?: Array<string>;

    /**
     * ClientLocation takes precedence over ClientIP regardless of clue order. Without
     * either clue, routing uses the location the request came from, then its IP address.
     */
    clues?: Array<Spec.Clue>;

    /**
     * Maximum runtime regardless of activity. Omit to use the organization's Chrome
     * default. Set to "0" to disable the hard timeout.
     */
    hardTimeout?: string;

    /**
     * After how long without input or API calls the instance is terminated, counted
     * from when it becomes ready. Example values 1m, 10m, 3h. Omitting it, or passing
     * a non-positive duration, uses the organization's Chrome default.
     */
    inactivityTimeout?: string;

    /**
     * Keeps pages from noticing the scripts that drive the browser through the
     * DevTools protocol, such as Playwright's and Puppeteer's. Those scripts then get
     * no console messages or uncaught errors from their pages, and Playwright's
     * `page.setContent` does not work. `exposeFunction`, and what Playwright builds on
     * it, such as `routeWebSocket`, fails with an error. A page can still notice a
     * console log capture while one runs. `stealth` turns this on.
     */
    hideAutomation?: boolean;

    /**
     * Automatically interact with supported CAPTCHA challenges. Challenge images are
     * sent to DeepInfra when recognition is needed. Customer input takes priority.
     * Disabled by default.
     */
    solveCaptchas?: boolean;

    /**
     * Extensions the browser loads before the instance turns ready, at most 10. Each
     * is a zip of an unpacked Manifest V3 extension, the folder that holds
     * manifest.json. Upload it as an asset, or give a URL to download it from.
     */
    initialAssets?: Array<Spec.InitialAsset>;

    /**
     * Restricts scheduling to regions in the given jurisdiction. Unlike region, this
     * is a hard constraint: the request never overflows to a region outside the
     * jurisdiction and fails when no region in the jurisdiction has capacity.
     */
    jurisdiction?: 'us' | 'eu';

    /**
     * The BCP 47 language tag the browser uses for its interface and asks pages for,
     * such as de-DE. Omit to keep en-US.
     */
    locale?: string;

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

    /**
     * The size of the browser's screen in pixels. Both sides are even numbers from 320
     * to 3840. Omit to keep 1280x800.
     */
    screen?: Spec.Screen;

    /**
     * The browser profile to restore before the instance turns ready, and to save
     * when it terminates: cookies, site storage, saved logins and preferences. A
     * profile is an asset of kind ChromeSnapshot, so spec.role must let the instance
     * read the names it restores and create, upload and update the key it saves.
     */
    snapshot?: Spec.Snapshot;

    /**
     * Makes websites less likely to block the browser. It sets `residentialProxy`,
     * `hideAutomation`, and the `timezone` and `locale` of the country the proxy exits
     * in: `proxyCountry`, or the United States without one. A `timezone`, `locale` or
     * `hideAutomation` of your own is kept. It cannot be combined with `proxy` or
     * `tunnel`. `hideAutomation` says what a script gives up for it.
     */
    stealth?: boolean;

    /**
     * The IANA time zone the browser and its pages run in, such as Europe/Berlin.
     * Omit to keep UTC.
     */
    timezone?: string;

    /**
     * Names a private tunnel, created in the console (Network) or the API, that
     * serves this instance. Creation fails while no connector (`lim tunnel run`)
     * holds it, and the instance becomes ready only after the tunnel attaches. The
     * browser then reaches the tunnel's destinations through it. An instance takes a
     * tunnel or a proxy, not both.
     */
    tunnel?: string;

    /**
     * Name of one of the organization's proxies, created in the console (Network),
     * with `client.proxies.create` or with `lim proxy create`. The browser sends the
     * proxy's domains through it for its whole life and everything else as usual; a
     * request to one of those domains fails if the proxy cannot carry it, and never
     * falls back to a direct one. Domains added to the proxy later apply to new
     * instances only. A proxy whose domains are `*` carries every request. A DevTools
     * script cannot give a browser context a proxy of its own while one is set. An
     * instance takes a proxy or a tunnel, not both.
     */
    proxy?: string;

    /**
     * Send the browser's traffic through a residential proxy that Limrun runs, so
     * sites see a residential address instead of a datacenter one. Every request goes
     * through it for the instance's whole life, and WebRTC sends no UDP outside it.
     * If the proxy cannot carry a request it fails, and never falls back to a direct
     * one. Limrun enables this per organization; elsewhere the create is refused. It
     * cannot be combined with `proxy`.
     *
     * The request carries it as `proxy: 'limrun/residential'`, which an API that
     * predates the residential proxy refuses instead of ignoring.
     */
    residentialProxy?: boolean;

    /**
     * The country the residential proxy exits in, as an uppercase ISO 3166-1
     * alpha-2 code such as `DE`. Only with `residentialProxy` or `stealth`. With
     * `residentialProxy` alone, leave it out for the country closest to the hardware the instance is placed on. A country that is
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
  }

  export namespace Spec {
    export interface InitialAsset {
      kind: 'Extension';

      source: 'URL' | 'AssetName' | 'AssetID';

      assetId?: string;

      assetName?: string;

      url?: string;
    }

    export interface Screen {
      height: number;

      width: number;
    }

    export interface Snapshot {
      /**
       * Asset name the profile is saved under when the instance terminates, and
       * restored from when restoreKeys is omitted.
       */
      key?: string;

      /**
       * Names to restore from, tried in order: the exact name first, then the newest
       * name starting with it. A profile saved by a later Chromium is skipped for the
       * next name.
       */
      restoreKeys?: Array<string>;
    }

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

export interface ChromeInstanceListParams extends ItemsParams {
  /**
   * Labels filter to apply to instances to return. Expects a comma-separated list of
   * key=value pairs (e.g., env=prod,region=us-west).
   */
  labelSelector?: string;

  /**
   * State filter to apply to Chrome instances to return. Each comma-separated
   * state will be used as part of an OR clause, e.g. "assigned,ready" will return all
   * instances that are either assigned or ready.
   *
   * Valid states: creating, assigned, ready, terminating, terminated, unknown
   */
  state?: string;
}

export declare namespace ChromeInstances {
  export {
    type ChromeInstance as ChromeInstance,
    type ChromeInstancesItems as ChromeInstancesItems,
    type ChromeInstanceUpdateParams as ChromeInstanceUpdateParams,
    type ChromeInstanceCreateParams as ChromeInstanceCreateParams,
    type ChromeInstanceListParams as ChromeInstanceListParams,
  };
}
