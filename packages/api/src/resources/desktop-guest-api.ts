import nodePath from 'path';
import { createHash } from 'crypto';

import { type ExecChildProcess } from '../exec-client';
import { syncFolder, type FolderSyncOptions } from '../folder-sync';
import { createIgnoreFn } from '../folder-sync-ignore';
import {
  pullQuery,
  pullTarget,
  pullToLocalPath,
  pushFile as pushLocalFile,
  trimTrailingSeparators,
  type PullResult,
} from '../internal/file-transfer';
import { nodeProxyTransport } from '../internal/proxy-transport';
import { startTcpTunnel, type TcpTunnelOptions, type Tunnel } from '../tunnel';
import {
  createBuildRun,
  createEnvApi,
  type EnvApi,
  deriveBasisCache,
  type BuildRunOptions,
  type SyncResult,
} from './daemon-client-shared';
import { type DesktopSend } from './desktop-client-shared';
import { bearer, type TokenSource } from '../token-source';

/** Options of a desktop client's `sync`. */
export interface DesktopSyncOptions {
  /**
   * The guest folder the local folder syncs into: absolute, or relative to the guest user's home
   * folder. Defaults to the local folder's name in the home folder.
   */
  destination?: string;
  /** Keep watching the local folder and sync each change. Defaults to false. */
  watch?: boolean;
  /**
   * Directory for the client-side sync cache, which keeps a folder per destination inside it.
   * Defaults to one under the OS temp directory.
   */
  basisCacheDir?: string;
  /**
   * Predicate for paths to leave out, on top of the folder's .gitignore files. Called with the
   * path relative to the folder, forward slashes, and a trailing '/' for folders.
   */
  ignore?: (relativePath: string) => boolean;
  /** Predicate for paths to sync that .gitignore would leave out, with `ignore`'s convention. */
  include?: (relativePath: string) => boolean;
  /** Called after every successful sync, including watch-triggered ones. */
  onSyncComplete?: FolderSyncOptions['onSyncComplete'];
}

/** What a desktop client's `sync` did. */
export interface DesktopSyncResult extends SyncResult {
  /** The guest folder the files went to, as it was sent. */
  destination: string;
}

/** One entry of a desktop client's `listFiles`. */
export interface DesktopFileEntry {
  name: string;
  /** The listed path joined with `name`, in the form it was asked; usable with pull and deleteFile. */
  path: string;
  isDirectory: boolean;
  /** Size in bytes of a regular file. */
  size?: number;
}

/** Where the guest's SSH server can be reached once a desktop client's `enableSsh` returns. */
export interface DesktopSshAccess {
  /** The guest account the key logs in as. */
  user: string;
  /** The guest port sshd listens on; forward a local port to it with `startPortForward`. */
  port: number;
}

/**
 * The file routes macOS, Windows and Chrome instances serve alike: one file up or down, a folder
 * down, a listing and a deletion. Each client documents them for its platform.
 */
export interface DesktopFilesApi {
  pushFile(localPath: string, remotePath: string): Promise<string>;
  pull(remotePath: string, localPath?: string): Promise<PullResult>;
  listFiles(path?: string): Promise<DesktopFileEntry[]>;
  deleteFile(path: string): Promise<void>;
}

/**
 * The guest routes macOS and Windows instances serve alike: commands, files, folder sync, port
 * forwarding and SSH. Each client documents them for its platform.
 */
export interface DesktopGuestApi extends EnvApi, DesktopFilesApi {
  run(commandLine: string, options?: BuildRunOptions): ExecChildProcess;
  enableSsh(publicKey: string): Promise<DesktopSshAccess>;
  startPortForward(
    localPort: number,
    remotePort: number,
    options?: TcpTunnelOptions & { hostname?: string },
  ): Promise<Tunnel>;
  sync(localFolder: string, options?: DesktopSyncOptions): Promise<DesktopSyncResult>;
}

/**
 * desktopGuestApi implements {@link DesktopGuestApi} for one instance. `guestPath` is the guest's
 * path flavor, `path.posix` on macOS and `path.win32` on Windows, which decides how a guest path's
 * last name is read.
 */
export function desktopGuestApi({
  apiUrl,
  token,
  log,
  send,
  guestPath,
}: {
  apiUrl: string;
  token: string | TokenSource;
  log: (level: 'debug' | 'info' | 'warn' | 'error', msg: string) => void;
  send: DesktopSend;
  guestPath: nodePath.PlatformPath;
}): DesktopGuestApi {
  return {
    run: createBuildRun({ apiUrl, token, log }),
    ...createEnvApi({ apiUrl, token }),
    ...desktopFilesApi({ apiUrl, token, guestPath }),

    enableSsh(publicKey) {
      return send('enableSsh', { publicKey }, (msg) => ({ user: msg['user'], port: msg['port'] }));
    },

    startPortForward(localPort, remotePort, options) {
      const url = new URL(apiUrl);
      url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
      url.pathname = `${url.pathname.replace(/\/$/, '')}/port-forward`;
      url.search = '';
      url.searchParams.set('port', String(remotePort));
      const { hostname, ...tunnelOptions } = options ?? {};
      return startTcpTunnel(url.toString(), token, hostname ?? '127.0.0.1', localPort, {
        mode: 'multiplexed',
        ...tunnelOptions,
      });
    },

    async sync(localFolder, options = {}) {
      const destination = trimTrailingSeparators(
        options.destination ?? nodePath.basename(nodePath.resolve(localFolder)),
        guestPath,
      );
      // The instance names the folder by the destination's last part, and checks it against this.
      const rootName = guestPath.basename(destination);
      if (!rootName || rootName === '~' || rootName === '.' || rootName === '..') {
        throw new Error(`destination "${options.destination}" must name a folder of its own, such as ~/app`);
      }
      // One cache per local folder and destination, so two destinations never share a basis.
      const { cacheKey, basisCacheDir } = deriveBasisCache(localFolder, options.basisCacheDir);
      // A folder of its own under the cache for each destination, given or default: a basis
      // describes what one guest folder holds, so two destinations never share one.
      const scoped = nodePath.join(
        basisCacheDir,
        createHash('sha1').update(destination).digest('hex').slice(0, 8),
      );
      const result = await syncFolder(localFolder, {
        apiUrl,
        token,
        udid: cacheKey,
        install: false,
        launchMode: 'None',
        url: `${apiUrl}/folder-sync?${new URLSearchParams({ path: destination }).toString()}`,
        rootName,
        ignoreFn: await createIgnoreFn(localFolder, {
          // The whole cache, every destination's folder in it, stays out of the walk.
          basisCacheDir,
          log,
          xcodeDefaults: false,
          nestedGitignore: true,
          ...(options.ignore ? { additional: options.ignore } : {}),
          ...(options.include ? { include: options.include } : {}),
        }),
        basisCacheDir: scoped,
        watch: options.watch ?? false,
        log,
        syncSymlinks: true,
        ...(options.onSyncComplete ? { onSyncComplete: options.onSyncComplete } : {}),
      });
      return {
        destination,
        ...(result.bytesSent !== undefined ? { bytesSent: result.bytesSent } : {}),
        ...(result.stopWatching ? { stopWatching: result.stopWatching } : {}),
      };
    },
  };
}

/**
 * desktopFilesApi implements {@link DesktopFilesApi} for one instance. `guestPath` is the instance's
 * path flavor, which decides how a path's last name is read. `home` names the folder a listing
 * without a path shows, for error messages.
 */
export function desktopFilesApi({
  apiUrl,
  token,
  guestPath,
  home = '~',
}: {
  apiUrl: string;
  token: string | TokenSource;
  guestPath: nodePath.PlatformPath;
  home?: string;
}): DesktopFilesApi {
  const filesUrl = (path: string, extra = '') =>
    `${apiUrl}/files?${new URLSearchParams({ path }).toString()}${extra ? `&${extra}` : ''}`;
  const checked = async (response: Response, what: string) => {
    if (!response.ok) throw new Error(`${what} failed: ${response.status} ${await response.text()}`);
    return response;
  };

  return {
    pushFile(localPath, remotePath) {
      if (!remotePath) throw new Error('remotePath must not be empty');
      return pushLocalFile(filesUrl(remotePath), token, localPath, true);
    },

    async pull(remotePath, localPath) {
      if (!remotePath) throw new Error('remotePath must not be empty');
      const target = await pullTarget(remotePath, localPath, guestPath);
      return pullToLocalPath(filesUrl(remotePath, pullQuery()), token, remotePath, target);
    },

    async listFiles(path) {
      const query = path ? `?${new URLSearchParams({ path }).toString()}` : '';
      const response = await nodeProxyTransport.fetch(`${apiUrl}/files/list${query}`, {
        headers: { Authorization: await bearer(token) },
      });
      await checked(response as unknown as Response, `Listing of '${path ?? home}'`);
      return ((await response.json()) as { entries: DesktopFileEntry[] }).entries;
    },

    async deleteFile(path) {
      if (!path) throw new Error('path must not be empty');
      const response = await nodeProxyTransport.fetch(filesUrl(path), {
        method: 'DELETE',
        headers: { Authorization: await bearer(token) },
      });
      await checked(response as unknown as Response, `Deletion of '${path}'`);
    },
  };
}
