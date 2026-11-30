import { DeviceDetachUnavailableError } from '../device-detach';
import { directInstanceHttpError } from '../internal/direct-instance-errors';
import { nodeProxyTransport } from '../internal/proxy-transport';
import {
  GradleSnapshotRequestUnavailableError,
  GradleSnapshotTimeoutError,
  isGradleRestoreTerminal,
  type GradleInstanceSnapshot,
  type GradleSnapshotRequest,
  type GradleSnapshotRestoreOptions,
} from '../gradle-snapshot';
import { sleep } from '../internal/utils/sleep';
import type { AndroidInstance } from './android-instances';
import { pullBuildFile } from '../internal/build-pull-file';
import { normalizeAssetUpload, type BuildUpload } from '../lib/asset-permissions';
import { GradleInstances, type GradleInstance } from './gradle-instances';
import { APIPromise } from '../core/api-promise';
import { RequestOptions } from '../internal/request-options';
import { path } from '../internal/utils/path';
import { instanceToken } from '../instance-token';
import {
  exec,
  observeExecLogs,
  type ExecChildProcess,
  type ExecLogOptions,
  type ExecLogResult,
  type GradleBuildExecRequest,
  type GradlePlaystoreConfig,
  type GradleReactNativeConfig,
  type GradleSigningConfig,
  type WebhookConfig,
} from '../exec-client';
export type { ExecLogOptions, ExecLogResult } from '../exec-client';
import { syncFolder as syncFolderImpl, type FolderSyncOptions } from '../folder-sync';
import { createIgnoreFn } from '../folder-sync-ignore';
import {
  createBuildRun,
  type BuildRunOptions,
  createDaemonLogger,
  deriveBasisCache,
  type BuildLog,
  type LogLevel,
  type SyncResult,
} from './daemon-client-shared';

export type GradleCreateClientParams = { logLevel?: LogLevel } & (
  | { instance: GradleInstance }
  | { apiUrl: string; token: string }
);

export type GradleSyncOptions = {
  /** Keep watching the source tree and sync changes. Defaults to false. */
  watch?: boolean;
  /** Called after the initial sync and each successful watch-triggered sync. */
  onSyncComplete?: FolderSyncOptions['onSyncComplete'];
  /** Extra files to sync to paths relative to the remote workspace. */
  additionalFiles?: FolderSyncOptions['additionalFiles'];
  /**
   * Directory for the client-side folder-sync cache.
   * Defaults to a temporary directory under the OS temp directory.
   */
  basisCacheDir?: string;
  /**
   * Optional predicate for ignoring files and directories during sync.
   * Called with the relative path from the sync root (using forward slashes).
   * For directories, the path ends with '/'.
   * Return true to ignore, false to keep.
   */
  ignore?: (relativePath: string) => boolean;
  /**
   * Optional predicate for force-including paths that would otherwise be
   * dropped. Same calling convention as `ignore`; return true to force-sync.
   */
  include?: (relativePath: string) => boolean;
};

export type GradleBuildOptions = {
  /** Extra KEY=VALUE entries shared by all build phases; sandbox paths remain managed. */
  env?: string[];
  /** Secret references resolved by the workload; overrides saved bindings for this operation. */
  envFromSecret?: Record<string, string>;
  fileFromSecret?: Record<string, string>;
  /**
   * Gradle tasks to run. Omit for the server default (assembleDebug, or
   * bundleRelease when signing is set).
   */
  tasks?: string[];
  /** Relative path to the Gradle root when auto-discovery is ambiguous. */
  projectPath?: string;
  /** Upload the built artifact as a named org asset, or to a presigned URL. */
  upload?: BuildUpload;
  /** React Native / Expo tuning. */
  reactNative?: GradleReactNativeConfig;
  /** Release signing config; presence makes bundleRelease the default task. */
  signing?: GradleSigningConfig;
  /**
   * HTTP callback fired once the build reaches a terminal state, POSTed the
   * build result. Delivery is best-effort and never fails the build.
   */
  webhook?: WebhookConfig;
  /** Publish the signed AAB to Google Play; see GradlePlaystoreConfig. */
  playstore?: GradlePlaystoreConfig;
};

export type GradleRunOptions = BuildRunOptions;

export type EmulatorStatus = {
  attached: boolean;
  apiUrl?: string;
  latestBuildId?: string;
  installedLastBuild: boolean;
  installError?: string;
};

export type GradleClient = {
  /** Attach an emulator, install the latest retained APK, and auto-install future builds. */
  attachEmulator(emulator: AndroidInstance | { apiUrl: string; token: string }): Promise<EmulatorStatus>;
  getEmulator(): Promise<EmulatorStatus>;
  /** Disconnect the emulator, keeping both instances and installed apps. */
  detachEmulator(): Promise<EmulatorStatus>;
  /** Stream a regular file to disk. Paths may be absolute or relative to the synced project root. */
  pullFile(remotePath: string, localPath: string): Promise<void>;
  sync(localCodePath: string, opts?: GradleSyncOptions): Promise<SyncResult>;
  gradlebuild(options?: GradleBuildOptions): ExecChildProcess;
  run(commandLine: string, options?: GradleRunOptions): ExecChildProcess;
  /** Replay an existing build's logs, optionally following it to completion. */
  observeBuildLogs(execId: string, options?: ExecLogOptions): Promise<ExecLogResult>;
  /**
   * Give the instance its disk snapshot names and encryption key, restore, and resolve with the
   * restore's final state. Call it once the instance is ready and before syncing. The instance
   * keeps the names for its lifetime: asking again with the same names answers with the restore
   * that already ran, other names are refused with HTTP 409. A failed or skipped restore leaves a
   * usable cold workspace. The restore is read from the instance itself, because these names
   * never reach the instance's spec.
   */
  restoreSnapshot(options: GradleSnapshotRestoreOptions): Promise<GradleInstanceSnapshot>;
};

// Machine-local or regenerable files that must never reach the build
// sandbox: local.properties points at the developer's own SDK and would
// shadow the image's. Only ROOT-level cache/output dirs are defaulted;
// nested module build/ dirs are the project .gitignore's job (dropping any
// 'build' segment would silently exclude legitimate packages named build).
function gradleDefaultIgnore(relativePath: string): boolean {
  const trimmed = relativePath.endsWith('/') ? relativePath.slice(0, -1) : relativePath;
  const segments = trimmed.split('/');
  if (segments[segments.length - 1] === 'local.properties') {
    return true;
  }
  return segments.length === 1 && (trimmed === '.gradle' || trimmed === '.kotlin' || trimmed === 'build');
}

/** A restore waits past the instance's own fifteen-minute bound before giving up on it. */
const RESTORE_TIMEOUT_MS = 20 * 60 * 1000;

/** The build daemon's own snapshot report: its restore names the key it matched `key`. */
type InstanceSnapshotReport = {
  restore: Omit<GradleInstanceSnapshot['restore'], 'phase' | 'matchedKey'> & { phase: string; key?: string };
  save: GradleInstanceSnapshot['save'];
};

/** The daemon's report in the shape `getSnapshot` returns, so one set of readers handles both. */
function instanceSnapshot({ restore, save }: InstanceSnapshotReport): GradleInstanceSnapshot {
  const { key, phase, ...rest } = restore;
  return {
    // Older images report one phase for download and extraction, which `getSnapshot` calls downloading.
    restore: {
      ...rest,
      phase: (phase === 'restoring' ? 'downloading' : phase) as GradleInstanceSnapshot['restore']['phase'],
      ...(key && { matchedKey: key }),
    },
    save,
  };
}

// GradleBuildLog is one persisted build record from the director's
// GET /v1/gradle_instances/{id}/build_logs (operationId
// listGradleInstanceBuildLogs). The record shape is shared with xcode; see
// BuildLog.
export type GradleBuildLog = BuildLog;

declare module './gradle-instances' {
  interface GradleInstances {
    /**
     * List the instance's persisted build logs.
     */
    listBuildLogs(id: string, options?: RequestOptions): APIPromise<GradleBuildLog[]>;
    createClient(params: GradleCreateClientParams): Promise<GradleClient>;
  }
}

// The method bodies live in a subclass so they can use the protected
// `_client`. They are grafted onto the generated class below, instead of
// exporting the subclass, so that generated files need no custom-code patch
// to swap the class they export and instantiate.
class GradleInstancesHelpers extends GradleInstances {
  /**
   * List the instance's persisted build logs.
   */
  override listBuildLogs(id: string, options?: RequestOptions): APIPromise<GradleBuildLog[]> {
    return this._client.get(path`/v1/gradle_instances/${id}/build_logs`, options);
  }

  override async createClient(params: GradleCreateClientParams): Promise<GradleClient> {
    let apiUrl: string;
    let token: string;
    if ('instance' in params) {
      if (!params.instance.status.apiUrl) {
        throw new Error('Instance not ready: apiUrl is not available');
      }
      apiUrl = params.instance.status.apiUrl;
      token = instanceToken(params.instance);
    } else {
      apiUrl = params.apiUrl;
      token = params.token;
    }

    const log = createDaemonLogger('[GradleInstance]', params.logLevel ?? 'info');
    const client = this._client;

    async function emulatorRequest(
      body?: { apiUrl: string; token: string },
      method = body ? 'POST' : 'GET',
    ): Promise<EmulatorStatus> {
      const response = await nodeProxyTransport.fetch(`${apiUrl}/emulator`, {
        method,
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      if (method === 'DELETE' && response.status === 404) {
        await response.text().catch(() => undefined);
        throw new DeviceDetachUnavailableError('DELETE /emulator');
      }
      if (!response.ok)
        throw new Error(`Emulator attachment returned HTTP ${response.status}: ${await response.text()}`);
      return (await response.json()) as EmulatorStatus;
    }

    return {
      getEmulator: () => emulatorRequest(),
      detachEmulator: () => emulatorRequest(undefined, 'DELETE'),
      async attachEmulator(emulator) {
        if ('status' in emulator) {
          if (!emulator.status.apiUrl) throw new Error('Emulator is not ready: apiUrl is unavailable');
          return emulatorRequest({ apiUrl: emulator.status.apiUrl, token: instanceToken(emulator) });
        }
        return emulatorRequest(emulator);
      },
      async pullFile(remotePath: string, localPath: string): Promise<void> {
        await pullBuildFile(apiUrl, token, remotePath, localPath);
      },
      async sync(localCodePath: string, opts?: GradleSyncOptions): Promise<SyncResult> {
        const { cacheKey, basisCacheDir } = deriveBasisCache(localCodePath, opts?.basisCacheDir);
        const userIgnore = opts?.ignore;
        const codeSyncOpts: FolderSyncOptions = {
          apiUrl,
          token,
          udid: cacheKey,
          install: false,
          ignoreFn: await createIgnoreFn(localCodePath, {
            basisCacheDir,
            log,
            xcodeDefaults: false,
            // Honor nested module .gitignore files (app/.gitignore's /build,
            // etc.); gradleDefaultIgnore only covers root-level build/.gradle/
            // .kotlin, so without this a locally-built project would sync its
            // nested build/ artifact trees.
            nestedGitignore: true,
            additional: userIgnore ? (p) => gradleDefaultIgnore(p) || userIgnore(p) : gradleDefaultIgnore,
            ...(opts?.include ? { include: opts.include } : {}),
          }),
          basisCacheDir,
          watch: opts?.watch ?? false,
          launchMode: 'ForegroundIfRunning',
          log,
          syncSymlinks: true,
          ...(opts?.additionalFiles && { additionalFiles: opts.additionalFiles }),
          ...(opts?.onSyncComplete && { onSyncComplete: opts.onSyncComplete }),
        };

        const result = await syncFolderImpl(localCodePath, codeSyncOpts);
        const out: SyncResult = {};
        if (result.bytesSent !== undefined) {
          out.bytesSent = result.bytesSent;
        }
        if (result.stopWatching) {
          out.stopWatching = result.stopWatching;
        }
        return out;
      },

      run: createBuildRun({ apiUrl, token, log }),

      gradlebuild(options?: GradleBuildOptions): ExecChildProcess {
        const request: GradleBuildExecRequest = {
          command: 'gradlebuild',
          ...(options?.env?.length && { env: options.env }),
          ...(options?.envFromSecret && { envFromSecret: options.envFromSecret }),
          ...(options?.fileFromSecret && { fileFromSecret: options.fileFromSecret }),
          ...(options?.tasks?.length && { tasks: options.tasks }),
          ...(options?.projectPath && { projectPath: options.projectPath }),
          ...(options?.reactNative && { reactNative: options.reactNative }),
          ...(options?.signing && { signing: options.signing }),
          ...(options?.webhook && { webhook: options.webhook }),
          ...(options?.playstore && { playstore: options.playstore }),
        };

        if (options?.upload) Object.assign(request, normalizeAssetUpload(options.upload));

        return exec(request, { apiUrl, token, log });
      },

      observeBuildLogs(execId: string, options?: ExecLogOptions): Promise<ExecLogResult> {
        return observeExecLogs(execId, { apiUrl, token, log, ...options });
      },

      async restoreSnapshot({ onUpdate, timeoutMs = RESTORE_TIMEOUT_MS, key, restoreKeys, encryptionKey }) {
        const snapshotRequest = async (body?: GradleSnapshotRequest): Promise<GradleInstanceSnapshot> => {
          const response = await nodeProxyTransport.fetch(`${apiUrl}/snapshot`, {
            method: body ? 'POST' : 'GET',
            headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
            ...(body ? { body: JSON.stringify(body) } : {}),
          });
          if (response.status === 404) {
            await response.text().catch(() => undefined);
            throw new GradleSnapshotRequestUnavailableError();
          }
          if (!response.ok) {
            // The body is the daemon's reason, which never repeats the encryption key.
            throw directInstanceHttpError(
              'Disk snapshot request',
              response.status,
              (await response.text()).trim(),
              response.headers,
            );
          }
          return instanceSnapshot((await response.json()) as InstanceSnapshotReport);
        };
        const deadline = Date.now() + timeoutMs;
        let state = await snapshotRequest({
          ...(key !== undefined && { key }),
          ...(restoreKeys !== undefined && { restoreKeys }),
          ...(encryptionKey !== undefined && { encryptionKey }),
        });
        let reported = '';
        for (;;) {
          const seen = `${state.restore.phase}/${state.restore.reason ?? ''}`;
          if (seen !== reported) {
            reported = seen;
            onUpdate?.(state);
          }
          if (isGradleRestoreTerminal(state.restore.phase)) return state;
          if (Date.now() >= deadline) throw new GradleSnapshotTimeoutError('restore', timeoutMs, state);
          await sleep(1000);
          state = await snapshotRequest();
        }
      },
    };
  }
}

GradleInstances.prototype.listBuildLogs = GradleInstancesHelpers.prototype.listBuildLogs;
GradleInstances.prototype.createClient = GradleInstancesHelpers.prototype.createClient;
