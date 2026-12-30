import { APIResource } from '../core/resource';
import { APIPromise } from '../core/api-promise';
import { buildHeaders } from '../internal/headers';
import { RequestOptions } from '../internal/request-options';
import { path } from '../internal/utils/path';

export class Assets extends APIResource {
  /** Obtain upload URLs and the existing file MD5. Downloads require read permission. */
  createUploadURL(assetID: string, options?: RequestOptions): APIPromise<AssetUploadURLs> {
    return this._client.get(path`/v1/assets/${assetID}/upload_urls`, options);
  }

  /** Update editable metadata. The lookup name cannot be changed. */
  update(assetID: string, body: AssetUpdateParams, options?: RequestOptions): APIPromise<void> {
    return this._client.patch(path`/v1/assets/${assetID}`, {
      body,
      ...options,
      headers: buildHeaders([{ Accept: '*/*' }, options?.headers]),
    });
  }

  /**
   * List organization's all assets with given filters. If none given, return all
   * assets.
   */
  list(
    query: AssetListParams | null | undefined = {},
    options?: RequestOptions,
  ): APIPromise<AssetListResponse> {
    return this._client.get('/v1/assets', { query, ...options });
  }

  /**
   * Delete the asset with given ID.
   */
  delete(assetID: string, options?: RequestOptions): APIPromise<void> {
    return this._client.delete(path`/v1/assets/${assetID}`, {
      ...options,
      headers: buildHeaders([{ Accept: '*/*' }, options?.headers]),
    });
  }

  /**
   * Get the asset with given ID.
   */
  get(
    assetID: string,
    query: AssetGetParams | null | undefined = {},
    options?: RequestOptions,
  ): APIPromise<Asset> {
    return this._client.get(path`/v1/assets/${assetID}`, { query, ...options });
  }

  /**
   * Creates an asset and returns upload and download URLs. If there is a
   * corresponding file uploaded in the storage with given name, its MD5 is returned
   * so you can check if a re-upload is necessary. If no MD5 is returned, then there
   * is no corresponding file in the storage so downloading it directly or using it
   * in instances will fail until you use the returned upload URL to submit the file.
   */
  getOrCreate(body: AssetGetOrCreateParams, options?: RequestOptions): APIPromise<AssetGetOrCreateResponse> {
    return this._client.put('/v1/assets', { body, ...options });
  }
}

export interface Asset {
  id: string;

  kind: 'App' | 'Keychain' | 'MacOSSnapshot' | 'WindowsSnapshot' | 'ChromeSnapshot';

  name: string;

  /**
   * Human-readable display name for the asset. If not set, the name should be used.
   */
  displayName?: string;

  /**
   * When set, the time after which the asset is automatically deleted.
   */
  expiresAt?: string;

  /**
   * Returned only if there is a corresponding file uploaded already.
   */
  md5?: string;

  /**
   * @deprecated Deprecated: alias of platform, always mirrors it. Use platform
   * instead.
   */
  os?: 'ios' | 'android' | 'xcode' | 'macos';

  /**
   * The platform this asset is for. If not set, the asset is available for all
   * platforms.
   */
  platform?: 'ios' | 'android' | 'xcode' | 'macos';

  /**
   * The xcodebuild SDK the artifact was built against, e.g. "iphonesimulator" or
   * "macosx", recorded at build time. Empty for hand-uploaded assets. Only a "macosx"
   * build installs on a macOS instance.
   */
  targetSdk?: string;

  signedDownloadUrl?: string;

  signedUploadUrl?: string;

  /**
   * What a kind records about its file. A `MacOSSnapshot` or `WindowsSnapshot` records the guest it
   * restores onto.
   */
  metadata?: AssetSnapshotMetadata;

  /** SHA-256 of the uploaded file, for assets uploaded in parts. */
  sha256?: string;

  sizeBytes?: number;

  /** When the last complete upload finished. */
  publishedAt?: string;
}

/** The metadata of a `MacOSSnapshot` or `WindowsSnapshot` asset: a desktop instance's saved changes. */
export interface AssetSnapshotMetadata {
  /**
   * The guest a snapshot restores onto, and only onto: a macOS major version, such as `macos-27`,
   * or a Windows build and image lineage, such as
   * `windows-26100-srv2025eval-202612`.
   */
  compatKey: string;
  format: string;
  uncompressedSizeBytes: number;
  sourceInstanceId?: string;
}

export type AssetListResponse = Array<Asset>;

export interface AssetGetOrCreateResponse {
  id: string;

  kind: 'App' | 'Keychain' | 'MacOSSnapshot' | 'WindowsSnapshot' | 'ChromeSnapshot';

  name: string;

  /** Empty unless the credential grants read. */
  signedDownloadUrl: string;

  /** Empty unless the credential grants upload. */
  signedUploadUrl: string;

  /**
   * When set, the time after which the asset is automatically deleted.
   */
  expiresAt?: string;

  /**
   * Returned only if there is a corresponding file uploaded already.
   */
  md5?: string;

  platform?: 'ios' | 'android' | 'xcode' | 'macos';
}

export interface AssetListParams {
  /**
   * If true, also includes assets from Limrun App Store where you have access to.
   * App Store assets will be returned with a "appstore/" prefix in their names.
   */
  includeAppStore?: boolean;

  /**
   * Toggles whether a download URL should be included in the response
   */
  includeDownloadUrl?: boolean;

  /**
   * Toggles whether an upload URL should be included in the response
   */
  includeUploadUrl?: boolean;

  /**
   * Filters assets by kind.
   */
  kindFilter?: 'App' | 'Keychain' | 'MacOSSnapshot' | 'WindowsSnapshot' | 'ChromeSnapshot';

  /**
   * Maximum number of items to be returned. The default is 50.
   */
  limit?: number;

  /**
   * Case-sensitive exact match on the asset name. Cannot be combined with
   * namePrefixFilter. When combined with includeAppStore=true, a leading "appstore/"
   * is stripped before querying App Store assets (whose stored names never carry the
   * prefix).
   */
  nameFilter?: string;

  /**
   * Case-sensitive prefix match on the asset name. LIKE wildcards ("%", "\_") in the
   * value are treated as literal characters, not wildcards. Empty string is rejected
   * with 400; omit the parameter if no filtering is desired. Cannot be combined with
   * nameFilter. When combined with includeAppStore=true, a leading "appstore/" is
   * stripped before querying App Store assets (whose stored names never carry the
   * prefix); a partial prefix like "appstor" will not match any App Store assets.
   */
  namePrefixFilter?: string;
}

export interface AssetGetParams {
  /**
   * Toggles whether a download URL should be included in the response
   */
  includeDownloadUrl?: boolean;

  /**
   * Toggles whether an upload URL should be included in the response
   */
  includeUploadUrl?: boolean;
}

export interface AssetGetOrCreateParams {
  name: string;

  kind?: 'App' | 'Keychain';

  platform?: 'ios' | 'android' | 'xcode' | 'macos';

  /**
   * Optional time-to-live as a Go duration string (e.g. "24h"). When set, the asset
   * is deleted this long after now; minimum is 1m. Omit for no expiry. On re-upload
   * of an existing asset, a value updates the expiry while omitting it leaves the
   * current expiry unchanged.
   */
  ttl?: string;

  /**
   * Human-readable app title for the uploaded bundle, as users see it on iOS.
   * Builds through limbuild record it automatically from the bundle's
   * Info.plist; set it here for hand-uploaded bundles.
   */
  displayName?: string;

  /**
   * CFBundleIdentifier of the uploaded app bundle. Used by over-the-air
   * installation when present.
   */
  bundleIdentifier?: string;

  /**
   * CFBundleShortVersionString of the uploaded app bundle, e.g. 1.2.3.
   */
  shortVersion?: string;

  /**
   * CFBundleVersion of the uploaded app bundle, e.g. 42. Used by
   * over-the-air installation when present.
   */
  buildVersion?: string;

  /**
   * The app's primary URL scheme, e.g. "myapp" for myapp:// deep links.
   * Consumers such as the registry's OTA install page use it to offer an Open
   * button after installation.
   */
  deeplink?: string;
}

export type AssetKind = 'App' | 'Keychain' | 'MacOSSnapshot' | 'WindowsSnapshot' | 'ChromeSnapshot';

export type AssetPlatform = 'ios' | 'android' | 'xcode' | 'macos';

export declare namespace Assets {
  export {
    type Asset as Asset,
    type AssetKind as AssetKind,
    type AssetPlatform as AssetPlatform,
    type AssetListResponse as AssetListResponse,
    type AssetGetOrCreateResponse as AssetGetOrCreateResponse,
    type AssetListParams as AssetListParams,
    type AssetGetParams as AssetGetParams,
    type AssetGetOrCreateParams as AssetGetOrCreateParams,
    type AssetUpdateParams as AssetUpdateParams,
    type AssetUploadURLs as AssetUploadURLs,
  };
}

export interface AssetUpdateParams {
  displayName?: string;
  bundleIdentifier?: string;
  shortVersion?: string;
  buildVersion?: string;
  deeplink?: string;
  targetSdk?: string;
  ttl?: string;
}

export interface AssetUploadURLs {
  /** Existing file MD5. Omitted when no file exists; storage-check failures return an error. */
  md5?: string;
  signedUploadUrl: string;
  /** Upload the icon PNG with PUT and Content-Type: image/png. No other headers are required. */
  signedIconUploadUrl: string;
  /** Included only with read permission. */
  iconUrl?: string;
}
