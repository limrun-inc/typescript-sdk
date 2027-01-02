import { hasSession, sessionClient } from './lib/session';
import { instanceToken } from '@limrun/api/instance-token';
import { type GradleInstance } from '@limrun/api/resources/gradle-instances';
import { secretReadPermissions, permissionCovers } from './lib/secret-env';
import { creationPermissionFlag, delegatedPermissionsFromFlags } from './lib/delegated-permissions';
import { type IosDeviceSelection } from './lib/ios-device-selection';
import { Command, Errors, Flags, type Interfaces } from '@oclif/core';
import Limrun, {
  APIError,
  DeviceDetachUnavailableError,
  NotFoundError,
  PermissionDeniedError,
  GradleSnapshotGoneError,
  XcodeCacheGoneError,
  XcodeSelectionUnsupportedError,
  isDirectInstanceHttpError,
} from '@limrun/api';
import {
  clearLastInstanceId,
  loadAndroidInstanceCache,
  loadIosInstanceCache,
  loadLastAndroidInstance,
  loadLastIosInstance,
  loadLastXcodeInstance,
  loadXcodeInstanceCache,
  loadXcodeVersionPreference,
  setXcodeVersionPreference,
  readConfig,
  registerCreatedInstance,
  loadGradleInstanceCache,
  saveFetchedInstance,
  loadLastGradleInstance,
  loadLastMacosInstance,
  loadLastWindowsInstance,
  loadLastChromeInstance,
  type LastAndroidInstance,
  type LastIosInstance,
  type LastXcodeInstance,
  type LastGradleInstance,
  type LastMacosInstance,
  type LastWindowsInstance,
  type LastChromeInstance,
} from './lib/config';
import { needsGitHubActionsToken, usesWorkloadIdentity } from './lib/load-env';
import { githubActionsToken } from './lib/github-actions-token';
import { isLoginRequiredError, login } from './lib/auth';
import { getScopeKey, isGlobalScopeKey, setScopeOverride } from './lib/scope';
import { envInstanceTarget, instanceTypeFromId, type ManualInstanceType } from './lib/set-instance';
import { InstanceConnectionLostError } from './lib/instance-connection-lost';
import { renderTable } from './lib/formatting';
import { stopDaemon } from './lib/daemon';
import {
  detectInstanceType,
  ensureDaemonSession,
  renewingToken,
  saveConnection,
  sendSessionCommand,
  setSessionAutoStart,
} from './lib/instance-client-factory';
import { deleteCreatedInstance } from './lib/instance-cleanup';
import { DeleteOnExit } from './lib/delete-on-exit';
import { defaultSleep as sleep } from '@limrun/api';
import { formatBytes } from './lib/bytes';
import type { MacosClient } from '@limrun/api/resources/macos-instances-helpers';
import type { WindowsClient } from '@limrun/api/resources/windows-instances-helpers';
import type { ChromeClient } from '@limrun/api/resources/chrome-instances-helpers';
import { desktopLabels, type DesktopPlatform, type ScreenPlatform } from './lib/desktop-platform';
import {
  checkSnapshotEncryptionKey,
  gradleSnapshotConfig,
  gradleSnapshotPermissions,
  gradleSnapshotRequest,
  parseSnapshotConfig,
  restoreOutcome,
  restoreProgressLine,
  saveOutcome,
  saveProgressLine,
  skippedKeyLines,
  wantsRestore,
  type SnapshotState,
  type BuildSnapshotConfig,
  type CacheFlags,
} from './lib/cache';
import type {
  GradleClient,
  GradleSnapshotRequest,
  TokenSource,
  XcodeClient,
  XcodeSelectResult,
} from '@limrun/api';
import { SessionStreamLostError, XcodeSnapshotRequestUnavailableError } from '@limrun/api';
import { instanceLookupOptions } from '@limrun/api/resources/daemon-client-shared';
import type { XcodeInstance } from '@limrun/api/resources/xcode-instances';
import { type IosInstance } from '@limrun/api/resources/ios-instances';
import { formatXcode, resolveRequestedXcodeVersion, type RequestedXcodeVersion } from './lib/xcode-version';
import type { TunnelCommandIO } from './lib/tunnel-command';
import { cliUserAgent, detectAgent } from './lib/agent';
import { telemetryDisabled } from './lib/telemetry';
import { projectSnapshotConfig } from './lib/snapshot-project';

const VERSION = require('../package.json').version;
// Full instance-id shape only: prefix_region_suffix with a long TypeID suffix.
// TypeIDs are lowercase, so no /i flag; this avoids matching bare prefix words
// in error text (e.g. GRADLE_USER_HOME, gradle_wrapper) as if they were ids.
const INSTANCE_ID_PATTERN =
  /\b(?:ios|android|xcode|sandbox|gradle|macos|windows|chrome)_[a-z0-9]+_[a-z0-9]{20,}\b/;
/** Errors that an ended instance causes and that are not a NotFoundError. */
const ENDED_INSTANCE_ERRORS = [
  /^(?:exec failed:|env request failed:|Download failed:|Emulator attachment returned HTTP) 404\b/,
  // These match anywhere, because some calls and commands put their own words in front. The first is
  // the answer for an instance that is not there. A missing file on a running one has another text.
  /\bfailed: 404 404 page not found\b/,
  /\bUnexpected server response: 404\b/,
  // The instance ended during the command.
  /\bconnection closed\b/i,
  /\btunnel WebSocket closed\b/,
  // A killed process reports -1. Memory running out also kills one, on an instance that still runs.
  // `EEXIT` is how a command ends that prints no error text of its own, as with --json.
  /\b(?:exit code|EEXIT:) -1\b/,
  // The background session answers this while it tries to reconnect.
  /\bWebSocket is not connected or connection is not open\b/,
];
type XcodeTarget = LastXcodeInstance;
type XcodeReplacementIntent = 'standalone' | 'simulator-backed';
/** The products whose disk snapshots these helpers follow. */
type SnapshotKind = 'xcode' | 'gradle';
type SnapshotFollowResult = { state: SnapshotState; gone: boolean };
type CachePublicationFollow =
  | { start: number; result: SnapshotFollowResult }
  | { start: number; error: unknown };
/**
 * A publication being watched, and a signal for when the watching has actually begun. The
 * deletion waits for the latter, because the transitions it wants to see are the ones it is
 * about to cause.
 */
type CachePublicationWatch = { opened: Promise<void>; done: Promise<CachePublicationFollow> };
/** How long a delete waits for its subscription before going ahead unwatched. */
const CACHE_FOLLOW_OPEN_TIMEOUT_MS = 5_000;

/** An instance that was over before it reported any disk snapshot state. */
/**
 * The token service workload identities are exchanged at. LIMRUN_STS_BASE_URL overrides it, then
 * STS_URL, which Limrun sets in instance pods to their region's service, the one that verifies the
 * pod's identity. Otherwise it is https://sts.limrun.com.
 */
function stsBaseURL(): string {
  return (
    process.env['LIMRUN_STS_BASE_URL']?.trim() || process.env['STS_URL']?.trim() || 'https://sts.limrun.com'
  );
}

function isSnapshotGoneError(err: unknown): boolean {
  return err instanceof XcodeCacheGoneError || err instanceof GradleSnapshotGoneError;
}

/** The not-found error for an instance the API says is gone. */
class InstanceGoneError extends NotFoundError {
  constructor(
    id: string,
    /** Such as "has ended (OutOfMemory)"; unset when the API has no record of the instance. */
    readonly ended?: string,
  ) {
    super(404, { message: `Instance ${id} ${ended ?? 'was not found'}` }, undefined, new Headers());
  }
}

export abstract class BaseCommand extends Command {
  /** Lets get and delete take the instance ID as --id, like the commands that drive an instance. */
  static instanceIdFlag = Flags.string({ description: 'Instance ID to target. Same as the ID argument.' });

  static baseFlags = {
    'api-key': Flags.string({
      description:
        'API key to use for this command. Overrides the saved login and can also be provided via LIM_API_KEY.',
      env: 'LIM_API_KEY',
    }),
    json: Flags.boolean({
      description:
        'Output JSON for automation. Streams and watch modes emit newline-delimited JSON. Human-readable diagnostics go to stderr.',
      default: false,
    }),
    quiet: Flags.boolean({
      description: 'Suppress intermediate human-readable logs and only emit the final result.',
      default: false,
    }),
    create: Flags.boolean({
      description:
        'Create a replacement instance automatically if the remembered instance is not found. An instance named with --id or an env pin is never replaced.',
      default: true,
      allowNo: true,
    }),
    workspace: Flags.string({
      description:
        'Workspace used to resolve the most recent instance when no ID is given. Defaults to the current git repo/worktree (or a `lim set-workspace-dir` assignment), so parallel agents in separate worktrees stay isolated automatically. Can also be set via LIM_WORKSPACE.',
      env: 'LIM_WORKSPACE',
    }),
    daemon: Flags.boolean({
      description:
        'Route device commands through a background WebSocket daemon, starting it on first use, so repeated commands reuse the connection (~50ms instead of a fresh handshake). Disable with --no-daemon or LIM_DAEMON=false.',
      default: true,
      allowNo: true,
      env: 'LIM_DAEMON',
    }),
  };

  static permissionFlags = {
    permission: Flags.string({
      description:
        "Permission to add to a newly created instance's role, such as an asset grant or idtoken:*:create, repeatable. Upload destinations add their required permissions automatically.",
      multiple: true,
    }),
    'enable-identity-token': Flags.boolean({
      description:
        'Give a newly created instance short-lived identity tokens for your own cloud, by adding idtoken:*:create to its role. A running instance cannot gain them.',
      default: false,
    }),
  };

  /** --tunnel on the build commands that create an instance when none is targeted. */
  static tunnelFlags = {
    tunnel: Flags.string({
      description:
        'Name of a private tunnel, created in the console (Network) and run with lim tunnel run, for the ' +
        "instance this command creates. Builds reach the tunnel's hosts through an HTTP proxy. The last " +
        'instance is reused only when it names the same tunnel. Cannot be combined with --id.',
    }),
  };

  static readOnlyFlags = {
    'api-key': BaseCommand.baseFlags['api-key'],
    json: BaseCommand.baseFlags.json,
    quiet: BaseCommand.baseFlags.quiet,
    workspace: BaseCommand.baseFlags.workspace,
  };

  private _client?: Limrun;

  protected get client(): Limrun {
    if (!this._client) {
      const config = readConfig();
      const flags = this.parsedFlags;
      const apiKey =
        flags?.['api-key'] ||
        process.env['LIM_API_KEY'] ||
        (this.usesWorkloadIdentity() ? null : config.apiKey);
      const baseURL = config.apiEndpoint;
      const device = !apiKey && !this.usesWorkloadIdentity() && hasSession(baseURL);

      // Without a key, still hand out a client: instance-credential paths
      // (createClient with an instance apiUrl + token) never send the
      // management key, so set-instance and env-pinned targets work keyless.
      // A management call with the placeholder gets a 403 marked
      // "unauthenticated:", which withAuth turns into login guidance or a
      // re-login.
      const Client = device ? sessionClient(baseURL) : Limrun;
      this._client = new Client({
        apiKey: (apiKey as string) || (this.usesWorkloadIdentity() || device ? null : 'unauthenticated'),
        ...(device ? { defaultHeaders: { Authorization: null } } : {}),
        workloadToken: !apiKey && needsGitHubActionsToken() ? githubActionsToken : undefined,
        baseURL,
        stsBaseURL: stsBaseURL(),
        userAgent: cliUserAgent(VERSION, telemetryDisabled() ? undefined : detectAgent()),
        ...(this.shouldSuppressInfo() ? { logLevel: 'warn' as const } : {}),
      });
    }
    return this._client;
  }

  protected usesWorkloadIdentity(): boolean {
    return !this.parsedFlags?.['api-key'] && usesWorkloadIdentity();
  }

  private _parsedFlags?: Record<string, unknown>;
  protected snapshotProjectPath?: string;
  /**
   * Model and iOS version for the simulator a simulator-backed target is created with. Set by
   * commands that let the caller choose it, such as xcode test; the 404 retry reads it too.
   */
  protected autoCreateSimulator?: IosDeviceSelection;
  /**
   * Set when only a live recorded Xcode sandbox will do, as for a rerun of tests it already
   * built: resolveSimulatorBackedXcodeTargetOrCreate then fails instead of creating a new one.
   */
  protected existingXcodeSandboxOnly?: string;
  private _lastResolvedInstanceId?: string;
  private _lastResolvedExpectedType?: 'ios' | 'android' | 'xcode' | 'gradle';
  private _xcodeReplacementIntent?: XcodeReplacementIntent;
  /** Where resolveXcodeTarget found its target; only a remembered one may be forgotten. */
  private _lastResolvedXcodeSource?: 'explicit' | 'env' | 'memory';
  private _overrideInstanceId?: string;
  /**
   * Remembered instances a resolver fell back to. A 404 replaces only these and instances this run
   * created. Any other target came from an ID or an env pin, the caller's choice, and replacing it
   * would run the work on an instance the caller never picked. Unknown means not replaced.
   */
  private _replaceableInstanceIds = new Set<string>();
  private _createRetryCount = 0;
  // Server-side instances THIS invocation created, so a path that abandons one
  // (e.g. it turns out not to support RBE) can delete it instead of leaking a
  // billed instance. Only instances we created are eligible — never a user
  // --id or a pre-existing cached instance. Protected so the factories that
  // populate it and the helpers that read it stay in one visibility tier.
  protected _instancesCreatedThisRun = new Set<string>();
  /** Instances this run deleted, so the end in their records explains no failure. */
  private readonly _instancesDeletedThisRun = new Set<string>();

  protected get parsedFlags(): Record<string, unknown> | undefined {
    return this._parsedFlags;
  }

  protected setParsedFlags(flags: Record<string, unknown>): void {
    this._parsedFlags = flags;
    const workspace = flags['workspace'];
    // The xcodebuild-backed commands shadow --workspace with the .xcworkspace
    // file; feeding that into the scope override would silently switch the
    // last-instance scope and create fresh billed instances. Shadowing is
    // detectable: a command that redefines the flag no longer carries the
    // base definition by reference.
    const commandFlags = (this.constructor as typeof BaseCommand).flags as
      | Record<string, unknown>
      | undefined;
    const workspaceIsScope = commandFlags?.['workspace'] === BaseCommand.baseFlags.workspace;
    if (workspaceIsScope && typeof workspace === 'string' && workspace.trim()) {
      setScopeOverride(workspace.trim());
    }
    setSessionAutoStart({
      enabled: flags['daemon'] !== false,
      silent: Boolean(flags['json']) || Boolean(flags['quiet']),
    });
  }

  protected isJsonEnabled(): boolean {
    return Boolean(this.parsedFlags?.json);
  }

  // bin/json-errors.cjs reads --json from argv, which misses commands whose JSON output is on by
  // default. Marking the error lets their failures follow the JSON error contract too. A parse
  // failure arrives before any flags exist, so it falls back to the command's declared default.
  override async catch(err: Parameters<Command['catch']>[0]): Promise<unknown> {
    const json =
      this.parsedFlags ?
        this.isJsonEnabled()
      : (this.constructor as { flags?: { json?: { default?: unknown } } }).flags?.json?.default === true;
    if (json && err && typeof err === 'object') {
      (err as { jsonOutput?: boolean }).jsonOutput = true;
    }
    return super.catch(err);
  }

  protected isQuietEnabled(): boolean {
    return Boolean(this.parsedFlags?.quiet);
  }

  /** For --rm: deletes what the command creates when it ends. */
  protected deleteOnExit(): DeleteOnExit {
    return new DeleteOnExit(
      (line) => this.info(line),
      (line) => this.warn(line),
    );
  }

  protected shouldSuppressInfo(): boolean {
    return this.isJsonEnabled() || this.isQuietEnabled();
  }

  /** ` in this workspace (<key>)`, or empty when resolved to the shared global slot. */
  protected scopeSuffix(): string {
    const key = getScopeKey();
    return isGlobalScopeKey(key) ? '' : ` in this workspace (${key})`;
  }

  /** Resolves the ID given as an argument or as --id, refusing two different ones. */
  protected requestedInstanceId(arg: string | undefined, flag: string | undefined): string | undefined {
    if (arg && flag && arg !== flag) {
      this.error(`Got two instance IDs, ${arg} and ${flag}. Pass one.`);
    }
    return arg ?? flag;
  }

  protected info(message = ''): void {
    if (!this.shouldSuppressInfo()) {
      super.log(message);
    }
  }

  // Keep stdout machine-readable even if a human message bypasses info().
  override log(message = '', ...args: any[]): void {
    if (this.isJsonEnabled()) this.logToStderr(message, ...args);
    else super.log(message, ...args);
  }

  protected output(message = ''): void {
    this.log(message);
  }

  protected outputResult(data: unknown, message: string): void {
    if (this.isJsonEnabled()) this.outputJson(data);
    else this.output(message);
  }

  /** Streams use one complete JSON value per line, including embedded newlines. */
  protected outputEvent(data: unknown): void {
    super.log(JSON.stringify(data));
  }

  /** Adapter passed to the shared tunnel command flows in lib/tunnel-command. */
  protected tunnelCommandIO(): TunnelCommandIO {
    return {
      error: (message) => this.error(message),
      output: (message) => this.output(message),
      info: (message) => this.info(message),
      outputJson: (value) => this.outputJson(value),
      isJsonEnabled: () => this.isJsonEnabled(),
    };
  }

  /**
   * Refuses a blank ID, which a script passes when its create call failed. Falling back to the last
   * used instance would act on, or even delete, one that belongs to other work.
   */
  protected override async parse<
    F extends Record<string, any>,
    B extends Record<string, any>,
    A extends Record<string, any>,
  >(options?: Interfaces.Input<F, B, A>, argv?: string[]): Promise<Interfaces.ParserOutput<F, B, A>> {
    const parsed = await super.parse(options, argv);
    const isBlank = (value: unknown) => typeof value === 'string' && value.trim() === '';
    const blankFlag = ['id', 'ios-id', 'simulator-id'].find((name) => isBlank(parsed.flags[name]));
    const blankArg = Object.keys(parsed.args).find(
      (name) => (name === 'id' || name === 'simulator' || name.endsWith('Id')) && isBlank(parsed.args[name]),
    );
    if (blankFlag || blankArg) {
      const name = blankFlag ? `--${blankFlag}` : `The ${blankArg} argument`;
      this.error(`${name} is blank. Check the variable or command that should set it.`);
    }
    return parsed;
  }

  /**
   * Parses a command that forwards the arguments after `--` to a remote tool. oclif's argv moves a
   * repeated token, such as a second `--es`, next to its first occurrence. The arguments after `--`
   * therefore come from the raw argv, in the order the user typed them.
   */
  protected async parsePassthrough<
    F extends Record<string, any>,
    B extends Record<string, any>,
    A extends Record<string, any>,
  >(options: Interfaces.Input<F, B, A>): Promise<Interfaces.ParserOutput<F, B, A>> {
    const delimiter = this.argv.indexOf('--');
    if (delimiter < 0) {
      return this.parse(options);
    }
    const passthrough = this.argv.slice(delimiter + 1);
    const parsed = await this.parse(options, this.argv.slice(0, delimiter));
    return { ...parsed, argv: [...parsed.argv, ...passthrough] };
  }

  /**
   * The error for an instance the API says is gone, else undefined. A runtime's 404 can mean a
   * deleted instance or an operation the runtime predates, and only the API tells them apart. Get
   * still serves a deleted instance's record, so its state decides. Instances this run created are
   * taken at their word, since the API may not list them yet.
   */
  protected async goneError(
    target: { id: string; type: ManualInstanceType },
    lookup?: typeof instanceLookupOptions,
  ): Promise<InstanceGoneError | undefined> {
    return this.wasCreatedThisRun(target.id) ? undefined : this.recordedEnd(target, lookup);
  }

  /**
   * What the instance's record says about its end. Environment pins and `set-instance` records
   * with a synthetic `_local_` id have no record to ask about.
   */
  private async recordedEnd(
    target: { id: string; type: ManualInstanceType },
    lookup?: typeof instanceLookupOptions,
  ): Promise<InstanceGoneError | undefined> {
    if (envInstanceTarget(target.type)?.id === target.id || target.id.startsWith(`${target.type}_local_`))
      return undefined;
    try {
      const { status } = await this.client[`${target.type}Instances`].get(target.id, lookup);
      if (status.state !== 'terminating' && status.state !== 'terminated') return undefined;
      const why = [status.terminationReason, status.errorMessage].filter(Boolean).join(': ');
      return new InstanceGoneError(target.id, `has ended${why && ` (${why})`}`);
    } catch (err) {
      if (err instanceof NotFoundError) return new InstanceGoneError(target.id);
      throw err;
    }
  }

  /**
   * How an instance ended, for the error of a command that already failed. Undefined when the API
   * cannot tell, so that the command's own error still shows.
   */
  private async endedAfterFailure(id: string): Promise<string | undefined> {
    const type = instanceTypeFromId(id);
    if (!type || this._instancesDeletedThisRun.has(id)) return undefined;
    try {
      return (await this.recordedEnd({ id, type }, instanceLookupOptions))?.ended;
    } catch {
      return undefined;
    }
  }

  /** Explains a 404 from an instance's runtime: goneError when the instance is gone, else `olderRuntime`. */
  protected async explainRuntime404(
    target: LastIosInstance | LastAndroidInstance,
    olderRuntime: string,
  ): Promise<never> {
    const gone = await this.goneError(target);
    if (gone) throw gone;
    this.error(olderRuntime);
  }

  protected async detachDevice<T>(
    target: LastXcodeInstance | LastGradleInstance,
    detach: () => Promise<T>,
  ): Promise<T> {
    try {
      return await detach();
    } catch (err) {
      if (!(err instanceof DeviceDetachUnavailableError)) throw err;
      throw (await this.goneError(target)) ?? err;
    }
  }

  protected async withAuth<T>(
    fn: () => Promise<T>,
    options: { createReplacement?: boolean } = {},
  ): Promise<T> {
    try {
      return await fn();
    } catch (err) {
      if (isLoginRequiredError(err)) {
        // A browser login must not replace an explicitly configured workload identity.
        if (this.usesWorkloadIdentity()) throw err;
        const config = readConfig();
        // Without any stored or passed credential the user never logged in;
        // "session expired" would be wrong and auto-login a surprise.
        if (!this.parsedFlags?.['api-key'] && !config.apiKey && !hasSession(config.apiEndpoint)) {
          this.error(
            'Not authenticated. Run `lim login` locally. For CI/CD, see `lim workload-identity setup --help`. You can also set LIM_API_KEY or pass --api-key.',
            {
              code: 'not_authenticated',
            },
          );
        }
        // An explicit key (--api-key, LIM_API_KEY) stays in use after a login,
        // so logging in cannot fix its rejection.
        if (this.parsedFlags?.['api-key'] || process.env['LIM_API_KEY']) {
          this.error('The API key was rejected; it may be revoked or expired.');
        }
        // The browser login flow logs through this.info and blocks on a
        // browser confirm. Without a terminal, or under --json/--quiet which
        // swallow that output, it hangs silently; fail with guidance instead.
        if (this.shouldSuppressInfo() || !process.stdin.isTTY || !process.stderr.isTTY) {
          this.error('Session expired. Run `lim login` to re-authenticate.');
        }
        this.info('Session expired. Logging in...');
        await login(config.apiEndpoint, config.consoleEndpoint, VERSION, {
          log: (message) => this.info(message),
        });
        this.info('You are logged in now.');
        // Reset client so it picks up the new key
        this._client = undefined;
        return this.withAuth(fn, options);
      }
      const mayHaveEnded =
        err instanceof Error &&
        !(err instanceof NotFoundError) &&
        (err instanceof InstanceConnectionLostError ||
          err instanceof SessionStreamLostError ||
          ENDED_INSTANCE_ERRORS.some((e) => e.test(err.message)));
      if (err instanceof NotFoundError || mayHaveEnded) {
        const explicitId = mayHaveEnded ? null : err.message.match(INSTANCE_ID_PATTERN)?.[0] ?? null;
        const instanceId = explicitId ?? this._lastResolvedInstanceId ?? null;
        const ended =
          err instanceof InstanceGoneError ? err.ended
          : instanceId ? await this.endedAfterFailure(instanceId)
          : undefined;
        // A live instance fails like this too, for example for a file it does not have, and the API
        // answers 404 for one this key cannot see. Only a record of its end settles it.
        if (mayHaveEnded && !ended) throw err;
        if (instanceId) {
          const outcome = ended ?? 'was not found';
          stopDaemon(instanceId);
          clearLastInstanceId(instanceId);
          // Decide before the cleanup below, which drops a created instance from the created set.
          const replaceable =
            this._replaceableInstanceIds.has(instanceId) || this.wasCreatedThisRun(instanceId);
          // Release an instance THIS invocation created so it doesn't keep
          // billing: eagerly when the error names it as gone, otherwise
          // only after a replacement is secured, because a 404 attributed
          // to _lastResolvedInstanceId by fallback may be misattributed
          // and the instance is only truly abandoned once the run has
          // switched away. Idempotent via the created-id set.
          if (explicitId) {
            await this.deleteCreatedInstance(explicitId);
          }
          // macOS, Windows and Chrome commands never create an instance on their own, so a
          // missing one is not replaced. Neither is one behind a lost connection or another of
          // these errors: the calls need what ended with it, such as its files, tools or apps.
          if (
            options.createReplacement !== false &&
            !mayHaveEnded &&
            !/^(?:macos|windows|chrome)_/.test(instanceId) &&
            this.shouldAutoCreateOnNotFound()
          ) {
            // A target set by URL and token, such as a simulator in a macOS instance, has no
            // record a replacement could stand in for.
            if (/^[a-z]+_local_/.test(instanceId)) {
              this.error(
                `${instanceId} is gone; it may have shut down. A target set by URL and token is never replaced. Set another one.`,
              );
            }
            if (!replaceable) {
              this.error(
                `Instance ${instanceId} ${
                  ended ?? 'was not found; it may have ended'
                }. An instance named with --id or an env pin is never replaced. Create a new one, or rerun without the ID to let the command create one.`,
              );
            }
            const replacement = await this.createReplacementInstance(instanceId);
            if (replacement) {
              await this.deleteCreatedInstance(instanceId);
              this.info(`Instance ${instanceId} ${outcome}. Created replacement instance ${replacement.id}.`);
              this._overrideInstanceId = replacement.id;
              this._createRetryCount += 1;
              try {
                return await this.withAuth(fn, options);
              } finally {
                this._createRetryCount -= 1;
                this._overrideInstanceId = undefined;
              }
            }
          }
          this.error(
            `Instance ${instanceId} ${outcome}. Local session and cached state were cleaned up. Create a new instance or target a different one.`,
            // A command that passes on its remote process's exit code still does.
            { exit: err instanceof Errors.CLIError ? err.oclif.exit : undefined },
          );
        }
      }
      throw err;
    }
  }

  protected outputTable(headers: string[], rows: string[][]): void {
    const flags = this.parsedFlags;
    if (flags?.json) {
      const objects = rows.map((row) => {
        const obj: Record<string, string> = {};
        headers.forEach((h, i) => {
          obj[h.toLowerCase().replace(/\s+/g, '_')] = row[i] || '';
        });
        return obj;
      });
      this.outputJson(objects);
    } else {
      this.output(renderTable(headers, rows));
    }
  }

  /** Says why an instance ended. Prints nothing while it runs. */
  protected outputTerminationReason(status: { terminationReason?: string }): void {
    if (status.terminationReason) this.output(`Termination Reason: ${status.terminationReason}`);
  }

  protected outputJson(data: unknown): void {
    super.log(JSON.stringify(data, null, 2));
  }

  /**
   * Runs the sibling `list` command (e.g. `ios:list` for `ios get`), forwarding
   * the base output/auth flags. Used by `get` commands to degrade to a listing
   * when no ID was given and no recent instance is remembered.
   */
  protected async runListFallback(commandId: string): Promise<void> {
    const flags = this.parsedFlags ?? {};
    const argv: string[] = [];
    if (flags['json']) argv.push('--json');
    if (flags['quiet']) argv.push('--quiet');
    if (typeof flags['api-key'] === 'string') argv.push('--api-key', flags['api-key'] as string);
    if (typeof flags['workspace'] === 'string') argv.push('--workspace', flags['workspace'] as string);
    await this.config.runCommand(commandId, argv);
  }

  protected consoleStreamUrl(instanceId: string): string {
    const baseUrl = readConfig().consoleEndpoint.replace(/\/+$/, '');
    return `${baseUrl}/stream/${instanceId}`;
  }

  // The console's builds page for an instance (where its live + persisted builds
  // appear). bazel streams to it via --bes_backend; this is just the link to view.
  protected consoleBuildUrl(instanceId: string): string {
    const baseUrl = readConfig().consoleEndpoint.replace(/\/+$/, '');
    return `${baseUrl}/builds/${instanceId}`;
  }

  protected signedStreamUrl(status: { signedStreamUrl?: string } | undefined): string | undefined {
    return status?.signedStreamUrl;
  }

  protected async resolveXcodeClient(target: XcodeTarget) {
    const connection = await this.resolveBuildConnection(target, this.client.xcodeInstances);
    try {
      return await this.client.xcodeInstances.createClient({
        ...connection,
        instanceId: target.id,
        logLevel: this.shouldSuppressInfo() ? 'warn' : 'info',
      });
    } catch (err) {
      // After a lookup the instance exists, so a 404 is about something else, such as its simulator.
      if (target.apiUrl && target.token && this.isCachedXcodeClientNotFound(err)) {
        throw this.notFound(target.id);
      }
      throw err;
    }
  }

  /** An Xcode or Gradle instance's apiUrl and token, from the cache or, failing that, the API. */
  private async resolveBuildConnection(
    target: XcodeTarget | LastGradleInstance,
    instances: {
      get(id: string, lookup?: typeof instanceLookupOptions): Promise<XcodeInstance | GradleInstance>;
    },
  ): Promise<{ apiUrl: string; token: string | TokenSource }> {
    const fetchConnection = async (lookup?: typeof instanceLookupOptions) => {
      const instance = await instances.get(target.id, lookup);
      const { apiUrl } = instance.status;
      const token = instanceToken(instance);
      if (!apiUrl) throw new Error(`Instance ${target.id} does not have an apiUrl. Is it ready?`);
      return { instance, apiUrl, token };
    };
    // Only updates a record: the folder's default can have changed while the command ran.
    const renew = async (lookup: typeof instanceLookupOptions) => {
      const { apiUrl, token } = await fetchConnection(lookup);
      saveConnection(target.id, { apiUrl, token });
      return token;
    };
    if (target.apiUrl && target.token) {
      return { apiUrl: target.apiUrl, token: renewingToken(target, target.token, renew) };
    }
    const { instance, apiUrl, token } = await fetchConnection();
    saveFetchedInstance(instance);
    return { apiUrl, token: renewingToken(target, token, renew) };
  }

  private tryResolveAndroidInstance(providedId: string | undefined): LastAndroidInstance | null {
    this._lastResolvedExpectedType = 'android';
    const id = this._overrideInstanceId ?? providedId;
    if (id) {
      const instance = this.androidInstanceFromId(id);
      this._lastResolvedInstanceId = instance.id;
      return instance;
    }

    const envTarget = envInstanceTarget('android');
    if (envTarget) {
      this._lastResolvedInstanceId = envTarget.id;
      return envTarget;
    }

    const instance = loadLastAndroidInstance();
    if (instance) {
      this._lastResolvedInstanceId = instance.id;
      this._replaceableInstanceIds.add(instance.id);
      return instance;
    }

    return null;
  }

  protected resolveAndroidInstance(providedId: string | undefined): LastAndroidInstance {
    const instance = this.tryResolveAndroidInstance(providedId);
    if (instance) {
      return instance;
    }

    throw new Error(
      `No instance ID provided and no recent android instance found${this.scopeSuffix()}.\n` +
        'Provide an instance ID or create one first with: lim android create',
    );
  }

  protected async resolveAndroidInstanceOrCreate(
    providedId: string | undefined,
  ): Promise<LastAndroidInstance> {
    const instance = this.tryResolveAndroidInstance(providedId);
    if (instance) {
      return instance;
    }

    if (!this.shouldAutoCreateOnNotFound()) {
      throw new Error(
        'No Android instance found.\n' +
          'Create one first with: lim android create, provide --id, or rerun without --no-create.',
      );
    }

    const replacement = await this.createAndroidInstance();
    this.info(`No recent Android instance found. Created instance ${replacement.id}.`);
    this._lastResolvedInstanceId = replacement.id;
    return replacement;
  }

  private tryResolveIosInstance(providedId: string | undefined): LastIosInstance | null {
    this._lastResolvedExpectedType = 'ios';
    const id = this._overrideInstanceId ?? providedId;
    if (id) {
      const instance = this.iosInstanceFromId(id);
      this._lastResolvedInstanceId = instance.id;
      return instance;
    }

    const envTarget = envInstanceTarget('ios');
    if (envTarget) {
      this._lastResolvedInstanceId = envTarget.id;
      return envTarget;
    }

    const instance = loadLastIosInstance();
    if (instance) {
      this._lastResolvedInstanceId = instance.id;
      this._replaceableInstanceIds.add(instance.id);
      return instance;
    }

    return null;
  }

  protected resolveIosInstance(providedId: string | undefined): LastIosInstance {
    const instance = this.tryResolveIosInstance(providedId);
    if (instance) {
      return instance;
    }

    throw new Error(
      `No instance ID provided and no recent ios instance found${this.scopeSuffix()}.\n` +
        'Provide an instance ID or create one first with: lim ios create',
    );
  }

  protected async resolveIosInstanceOrCreate(providedId: string | undefined): Promise<LastIosInstance> {
    const instance = this.tryResolveIosInstance(providedId);
    if (instance) {
      return instance;
    }

    if (!this.shouldAutoCreateOnNotFound()) {
      throw new Error(
        'No iOS instance found.\n' +
          'Create one first with: lim ios create, provide --id, or rerun without --no-create.',
      );
    }

    const replacement = await this.createIosInstance();
    this.info(`No recent iOS instance found. Created instance ${replacement.id}.`);
    this._lastResolvedInstanceId = replacement.id;
    return replacement;
  }

  protected resolveDeviceInstance(providedId: string | undefined): LastAndroidInstance | LastIosInstance {
    if (providedId) {
      const type = detectInstanceType(providedId);
      if (type === 'android') {
        return this.resolveAndroidInstance(providedId);
      }
      if (type === 'ios') {
        return this.resolveIosInstance(providedId);
      }
      throw new Error(
        'Sessions are for device interaction. Xcode and gradle instances use sync/build instead.',
      );
    }

    const envIos = envInstanceTarget('ios');
    if (envIos) {
      this._lastResolvedExpectedType = 'ios';
      this._lastResolvedInstanceId = envIos.id;
      return envIos;
    }

    const envAndroid = envInstanceTarget('android');
    if (envAndroid) {
      this._lastResolvedExpectedType = 'android';
      this._lastResolvedInstanceId = envAndroid.id;
      return envAndroid;
    }

    const ios = loadLastIosInstance();
    if (ios) {
      this._lastResolvedExpectedType = 'ios';
      this._lastResolvedInstanceId = ios.id;
      this._replaceableInstanceIds.add(ios.id);
      return ios;
    }

    const android = loadLastAndroidInstance();
    if (android) {
      this._lastResolvedExpectedType = 'android';
      this._lastResolvedInstanceId = android.id;
      this._replaceableInstanceIds.add(android.id);
      return android;
    }

    throw new Error(
      `No instance ID provided and no recent ios or android instance found${this.scopeSuffix()}.\n` +
        'Provide an instance ID or create one first with: lim ios create or lim android create',
    );
  }

  protected async resolveXcodeTarget(providedId: string | undefined): Promise<XcodeTarget> {
    if (this._overrideInstanceId) {
      this._lastResolvedXcodeSource = 'explicit';
      return this.xcodeTargetFromId(this._overrideInstanceId);
    }

    const parts = this.getCommandParts();
    this._lastResolvedExpectedType = 'xcode';
    if (providedId) {
      const target = this.xcodeTargetFromId(providedId);
      this._lastResolvedInstanceId = target.id;
      this._lastResolvedXcodeSource = 'explicit';
      return target;
    }

    const envTarget = envInstanceTarget('xcode');
    if (envTarget) {
      this._lastResolvedInstanceId = envTarget.id;
      this._lastResolvedXcodeSource = 'env';
      return envTarget;
    }

    const target = loadLastXcodeInstance();
    if (target) {
      this._lastResolvedInstanceId = target.id;
      this._replaceableInstanceIds.add(target.id);
      this._lastResolvedXcodeSource = 'memory';
      return target;
    }

    const noun = parts[0] ?? 'xcode';
    throw new Error(
      `No instance ID provided and no recent ${noun} instance found${this.scopeSuffix()}.\n` +
        `Provide an instance ID or create one first with: lim ${noun} create`,
    );
  }

  // TODO(turkenh): Share one check for whether a remembered instance matches the creation flags
  // (--inactivity-timeout, --tunnel), and one rejection of those flags with --id or an env pin,
  // across this resolver, resolveSimulatorBackedXcodeTargetOrCreate and resolveGradleTargetOrCreate.
  // A new creation-time flag then changes one place instead of every resolver.
  protected async resolveXcodeTargetOrCreate(providedId: string | undefined): Promise<XcodeTarget> {
    const roleFlag = creationPermissionFlag(this.parsedFlags);
    if (roleFlag && (providedId || envInstanceTarget('xcode'))) {
      throw new Error(
        `${roleFlag} applies at instance creation. An existing instance keeps its delegated permissions.`,
      );
    }
    const tunnel = this.creationTunnel('xcode', providedId);

    this._lastResolvedExpectedType = 'xcode';
    this._xcodeReplacementIntent = 'standalone';
    const id = this._overrideInstanceId ?? providedId;
    if (id) {
      const target = this.xcodeTargetFromId(id);
      this._lastResolvedInstanceId = target.id;
      return target;
    }

    // An env-pinned target is as explicit as --id: it wins over the cached
    // last-instance, is never bypassed for a fresh auto-created one, and
    // rejects creation-time settings the same way --id does.
    const envTarget = envInstanceTarget('xcode');
    if (envTarget) {
      if (this.autoCreateInactivityTimeout()) {
        throw new Error(
          '--inactivity-timeout controls a newly created instance and cannot be combined with an instance pinned by LIM_XCODE_INSTANCE_URL.',
        );
      }
      this._lastResolvedInstanceId = envTarget.id;
      return envTarget;
    }

    const target = loadLastXcodeInstance();
    // Creation-only lifecycle settings can require a fresh instance.
    // Explicit instance IDs above keep their existing configuration.
    // A remembered instance serves --tunnel only when it names the same tunnel.
    if (target && !this.autoCreateInactivityTimeout() && (!tunnel || target.spec?.tunnel === tunnel)) {
      this._lastResolvedInstanceId = target.id;
      this._replaceableInstanceIds.add(target.id);
      return target;
    }

    if (!this.shouldAutoCreateOnNotFound()) {
      throw new Error(
        'No standalone Xcode target found.\n' +
          'Create one first with: lim xcode create, provide --id, or rerun without --no-create.',
      );
    }

    const replacement = await this.createStandaloneXcodeInstance();
    this.info(
      target ?
        `Created instance ${replacement.id}.`
      : `No recent standalone Xcode target found. Created instance ${replacement.id}.`,
    );
    this._lastResolvedInstanceId = replacement.id;
    return replacement;
  }

  protected async resolveSimulatorBackedXcodeTargetOrCreate(
    providedId: string | undefined,
  ): Promise<XcodeTarget> {
    const roleFlag = creationPermissionFlag(this.parsedFlags);
    if (roleFlag && (providedId || envInstanceTarget('xcode'))) {
      throw new Error(
        `${roleFlag} applies at instance creation. An existing instance keeps its delegated permissions.`,
      );
    }

    const tunnel = this.creationTunnel('xcode', providedId);

    this._lastResolvedExpectedType = 'xcode';
    this._xcodeReplacementIntent = 'simulator-backed';
    const id = this._overrideInstanceId ?? providedId;
    if (id) {
      const target = this.xcodeTargetFromId(id);
      if (!(await this.hasRunningSimulator(await this.resolveXcodeClient(target)))) {
        throw new Error(
          `--ios requires an Xcode instance with a running simulator attached, but ${id} has none. Attach one with: lim ios create --attach ${id}`,
        );
      }
      this._lastResolvedInstanceId = target.id;
      return target;
    }

    // An env-pinned target is as explicit as --id, so it gets the same
    // attached-simulator requirement instead of a silent fallback, and
    // rejects creation-time settings the same way --id does.
    const envTarget = envInstanceTarget('xcode');
    if (envTarget) {
      if (this.autoCreateInactivityTimeout()) {
        throw new Error(
          '--inactivity-timeout controls a newly created instance and cannot be combined with an instance pinned by LIM_XCODE_INSTANCE_URL.',
        );
      }
      if (this.autoCreateSimulator) {
        throw new Error(
          '--model and --os-version choose a newly created simulator and cannot be combined with an instance pinned by LIM_XCODE_INSTANCE_URL.',
        );
      }
      if (!(await this.hasRunningSimulator(await this.resolveXcodeClient(envTarget)))) {
        throw new Error(
          `--ios requires an Xcode instance with a running simulator attached, but the one pinned by LIM_XCODE_INSTANCE_URL (${envTarget.id}) has none. Attach one with: lim ios create --attach`,
        );
      }
      this._lastResolvedInstanceId = envTarget.id;
      return envTarget;
    }

    const target = loadLastXcodeInstance();
    // A recorded target's simulator may be any device, so a requested one needs fresh instances.
    const forceFresh = Boolean(
      this.autoCreateInactivityTimeout() ||
        this.autoCreateSimulator ||
        (tunnel && target?.spec?.tunnel !== tunnel),
    );
    // The recorded Xcode target wins even when it has no running simulator:
    // attach one instead of abandoning it for a fresh sandbox, so a prior
    // `lim xcode sync` or `lim xcode create` keeps all commands pointed at
    // the same instance. Only a dead target falls through to creation.
    if (target && !forceFresh) {
      this._replaceableInstanceIds.add(target.id);
      try {
        const xcodeClient = await this.resolveXcodeClient(target);
        if (!(await this.hasRunningSimulator(xcodeClient))) {
          // Attaching creates a new iOS instance, so --no-create must stop here.
          if (!this.shouldAutoCreateOnNotFound()) {
            throw new Error(
              `The recorded Xcode target ${target.id} has no running simulator attached.\n` +
                `Attach one with: lim ios create --attach ${target.id}, or rerun without --no-create.`,
            );
          }
          // attachNewSimulator deletes the simulator itself when the attach fails.
          const { simulator } = await xcodeClient.attachNewSimulator();
          this._instancesCreatedThisRun.add(simulator.metadata.id);
          registerCreatedInstance(simulator);
          this.info(`Attached new simulator ${simulator.metadata.id} to Xcode target ${target.id}.`);
        }
        this._lastResolvedInstanceId = target.id;
        return target;
      } catch (err) {
        if (!(err instanceof NotFoundError) && !this.isCachedXcodeClientNotFound(err)) {
          throw err;
        }
        clearLastInstanceId(target.id);
      }
    }

    if (this.existingXcodeSandboxOnly) {
      throw new Error(this.existingXcodeSandboxOnly);
    }
    if (!this.shouldAutoCreateOnNotFound()) {
      throw new Error(
        'No simulator-backed Xcode target found.\n' +
          'Create one first with: lim xcode create --ios or lim xcode create --attach --simulator-id <ios-instance-ID>, or rerun without --no-create.',
      );
    }

    const replacement = await this.createSimulatorBackedXcodeInstance();
    this.info(
      target ?
        `Created instance ${replacement.id}.`
      : `No recent simulator-backed Xcode target found. Created instance ${replacement.id}.`,
    );
    this._lastResolvedInstanceId = replacement.id;
    return replacement;
  }

  /**
   * Whether the sandbox can install on its attached simulator. A sandbox still reports a simulator
   * that has ended as attached, so the API says whether it runs. Only a record of its end counts:
   * a sandbox set by URL and token works without a login, and its simulator can belong to an
   * organization this login cannot see.
   */
  private async hasRunningSimulator(xcodeClient: XcodeClient): Promise<boolean> {
    const { attached, simulator } = await xcodeClient.getSimulator();
    const id = simulator?.iosInstanceId;
    // A simulator inside a macOS instance carries that instance's ID and has no iOS record.
    if (!attached || !id?.startsWith('ios_')) return attached;
    try {
      const { status } = await this.client.iosInstances.get(id, instanceLookupOptions);
      return status.state !== 'terminating' && status.state !== 'terminated';
    } catch (err) {
      if (!(err instanceof NotFoundError || err instanceof PermissionDeniedError)) {
        const reason = err instanceof Error ? err.message : String(err);
        this.warn(`Could not check whether simulator ${id} still runs: ${reason}`);
      }
      return true;
    }
  }

  private isCachedXcodeClientNotFound(err: unknown): err is Error {
    return (
      err instanceof Error &&
      (err.message.includes('GET /info failed: 404') || err.message.includes('GET /simulator failed: 404'))
    );
  }

  private shouldAutoCreateOnNotFound(): boolean {
    if (this.parsedFlags?.create === false) {
      return false;
    }
    if (this._createRetryCount > 0) {
      return false;
    }
    const parts = this.getCommandParts();
    const noun = parts[0];
    const verb = parts[1];
    if (!['ios', 'android', 'xcode', 'gradle'].includes(noun)) {
      return false;
    }
    // Read-only or lifecycle verbs must never conjure an instance: `lim
    // gradle get <typo>` should fail with not-found, not create-and-show a
    // brand new sandbox. Nor may proxy, whose tunnels a new instance lacks,
    // or ca, since a CA belongs on the instance named.
    if (['create', 'delete', 'list', 'get', 'version', 'tools', 'logs', 'proxy', 'ca'].includes(verb)) {
      return false;
    }
    return true;
  }

  /** Creation-time inactivity timeout requested by commands such as xcode build. */
  private autoCreateInactivityTimeout(): string | undefined {
    return this.trimmedFlag('inactivity-timeout');
  }

  /** Creation-time private tunnel requested by commands such as xcode create and xcode build. */
  protected autoCreateTunnel(): string | undefined {
    return this.trimmedFlag('tunnel');
  }

  /** --tunnel for a command that creates a missing instance; one named explicitly keeps its tunnel. */
  private creationTunnel(type: 'xcode' | 'gradle', providedId: string | undefined): string | undefined {
    const tunnel = this.autoCreateTunnel();
    if (tunnel && (providedId || envInstanceTarget(type))) {
      throw new Error(
        `--tunnel applies at instance creation and cannot be combined with --id or LIM_${type.toUpperCase()}_INSTANCE_URL.`,
      );
    }
    return tunnel;
  }

  private trimmedFlag(name: string): string | undefined {
    const value = this.parsedFlags?.[name];
    return typeof value === 'string' && value.trim() ? value.trim() : undefined;
  }

  private async createReplacementInstance(
    instanceId?: string,
  ): Promise<LastAndroidInstance | LastIosInstance | LastXcodeInstance | LastGradleInstance | null> {
    // The command's resolved type outranks the id prefix: the retry re-runs
    // the SAME command, so the replacement must be what that command can
    // use. The prefix is only a fallback for 404s that arrive before any
    // resolution recorded a type (a stray foreign id embedded in an error
    // message must not switch the replacement's platform).
    let type = this._lastResolvedExpectedType ?? null;
    if (!type && instanceId) {
      try {
        type = detectInstanceType(instanceId);
      } catch {
        type = null;
      }
    }

    switch (type) {
      case 'gradle':
        return this.createStandaloneGradleInstance();
      case 'xcode':
        if (this._xcodeReplacementIntent === 'simulator-backed') {
          return this.createSimulatorBackedXcodeInstance();
        }
        return this.createStandaloneXcodeInstance();
      case 'ios':
        return this.createIosInstance();
      case 'android':
        return this.createAndroidInstance();
      default:
        return null;
    }
  }

  private async createIosInstance(): Promise<LastIosInstance> {
    const instance = await this.client.iosInstances.create({
      wait: true,
      spec: { role: { permissions: [] } },
    });
    this._instancesCreatedThisRun.add(instance.metadata.id);
    return registerCreatedInstance(instance) as LastIosInstance;
  }

  private async createAndroidInstance(): Promise<LastAndroidInstance> {
    const instance = await this.client.androidInstances.create({
      wait: true,
      spec: { role: { permissions: [] } },
    });
    this._instancesCreatedThisRun.add(instance.metadata.id);
    return registerCreatedInstance(instance) as LastAndroidInstance;
  }

  /** Whether `id` is a server-side instance THIS invocation auto-created. */
  protected wasCreatedThisRun(id: string | undefined): boolean {
    return !!id && this._instancesCreatedThisRun.has(id);
  }

  /** Preserve the live role while granting the exact target requested by --upload. */
  protected async ensureUploadPermissions(id: string, name: string): Promise<void> {
    const required = delegatedPermissionsFromFlags({ upload: name })!;
    await this.ensureInstancePermissions(id, required);
  }

  protected async ensureSecretPermissions(
    id: string,
    bindings: Record<string, string> | undefined,
    files?: Record<string, string>,
  ): Promise<void> {
    const required = [...secretReadPermissions(bindings), ...secretReadPermissions(files)];
    if (required.length) await this.ensureInstancePermissions(id, required);
  }

  protected async ensureInstallPermissions(id: string, name: string, assetId?: string): Promise<void> {
    const named = `asset:name/${name}:read`;
    const required = name.startsWith('appstore/') ? 'asset:*:read' : named;
    await this.ensureInstancePermissions(id, (existing) => {
      if (
        existing.some(
          (grant) =>
            permissionCovers(grant, required) ||
            (!name.startsWith('appstore/') && assetId && permissionCovers(grant, `asset:${assetId}:read`)),
        )
      )
        return [];
      // Catalog reads require a wildcard; automatic grants must stay scoped to one asset.
      if (name.startsWith('appstore/'))
        throw new Error(
          'Catalog installs require asset:*:read on the instance. Grant it explicitly before installing.',
        );
      if (/[*?]/.test(name))
        throw new Error(
          'Asset names containing * or ? require an existing read grant; automatic permissions would grant a pattern.',
        );
      return [named];
    });
  }

  protected async ensureInstancePermissions(
    id: string,
    required: string[] | ((existing: string[]) => string[]),
  ): Promise<void> {
    const resources = {
      xcode: this.client.xcodeInstances,
      gradle: this.client.gradleInstances,
      ios: this.client.iosInstances,
      android: this.client.androidInstances,
    } as const;
    const instances = resources[detectInstanceType(id)];
    for (let attempt = 0; attempt < 3; attempt++) {
      const { data: instance, response } = await instances.get(id).withResponse();
      const etag = response.headers.get('etag');
      const existing = instance.spec.role?.permissions;
      if (!etag || !existing || instance.status.state === 'terminated') {
        this.error('This instance has no editable live role. Update the server or select a live instance.');
      }
      const missing = typeof required === 'function' ? required(existing) : required;
      if (missing.every((permission) => existing.some((granted) => permissionCovers(granted, permission))))
        return;
      const permissions = [...new Set([...existing, ...missing])];
      try {
        await instances.update(id, { ifMatch: etag, spec: { role: { permissions } } });
        return;
      } catch (err) {
        if (!(err instanceof APIError) || err.status !== 412 || attempt === 2) throw err;
      }
    }
  }

  /** Derive a project key only when creating a sandbox with no explicit snapshot settings. */
  protected cacheConfigFromFlags(
    kind: SnapshotKind = 'xcode',
    flags: Record<string, unknown> | undefined = this.parsedFlags,
    keyFlag = '--snapshot-key',
  ): BuildSnapshotConfig | undefined {
    if (!flags) return undefined;
    const asString = (name: string) =>
      typeof flags[name] === 'string' ? (flags[name] as string) : undefined;
    const explicit = {
      'no-snapshot': flags['no-snapshot'] === true,
      'snapshot-ttl': asString('snapshot-ttl'),
      'snapshot-key': asString('snapshot-key'),
      'snapshot-restore-keys': asString('snapshot-restore-keys'),
      'snapshot-paths': asString('snapshot-paths'),
    };
    const config = projectSnapshotConfig(explicit, this.snapshotProjectPath ?? process.cwd(), kind);
    if (!parseSnapshotConfig(explicit) && !explicit['no-snapshot']) {
      this.info(
        config?.key ?
          `Disk snapshot key: ${config.key}`
        : `Could not derive a disk snapshot key from Git origin. Use ${keyFlag} to enable snapshots.`,
      );
    }
    return config;
  }

  protected async buildSnapshotTip(instanceId: string, kind: SnapshotKind = 'xcode'): Promise<string> {
    // A key sent with --snapshot-encryption-key lives in the instance, not in the config read here.
    if (
      this.isJsonEnabled() ||
      this.parsedFlags?.['no-snapshot'] ||
      this.parsedFlags?.['snapshot-encryption-key']
    )
      return '';
    try {
      const options = { timeout: 2000, maxRetries: 0 };
      const snapshot =
        kind === 'gradle' ?
          await this.client.gradleInstances.getSnapshot(instanceId, options)
        : await this.client.xcodeInstances.getCache(instanceId, options);
      if (snapshot.config) return '';
    } catch {
      // Unknown snapshot state must not change the build result or suggest a redundant key.
      return '';
    }
    return '\nTip: Use --snapshot-key <project-key> for disk snapshots to build under 60 seconds!';
  }

  /**
   * Waits for snapshot restore before building. Cache failures leave the instance usable,
   * so report them and continue with the server's cold workspace fallback.
   */
  protected async awaitCacheRestore(instanceId: string, kind: SnapshotKind = 'xcode'): Promise<void> {
    const start = Date.now();
    this.info('Restoring disk snapshot...');
    let result;
    try {
      result = await this.followSnapshotState(kind, instanceId, {
        side: 'restore',
        onUpdate: (cache) => {
          const line = restoreProgressLine(cache);
          if (line) this.info(line);
        },
      });
    } catch (err) {
      if (isSnapshotGoneError(err)) {
        // Not a wait that broke but an instance that ended, so there is nothing to keep or check.
        throw new Error(`Instance ${instanceId} was collected before its disk snapshot restore started.`);
      }
      // Sync and build also wait for the server's restore gate. Losing status updates
      // must not prevent either operation from reaching that gate.
      this.warn(
        `Could not follow the disk snapshot restore of ${instanceId}: ${
          err instanceof Error ? err.message : String(err)
        }. Continuing on the existing instance.`,
      );
      return;
    }
    if (result.gone) {
      throw new Error(
        `Instance ${instanceId} was gone before its disk snapshot restore finished (last phase: ${result.state.restore.phase}).`,
      );
    }
    this.reportRestoreOutcome(result.state, Date.now() - start);
  }

  /** Prints how a restore ended, warning only when the warm workspace asked for is not there. */
  private reportRestoreOutcome(state: SnapshotState, elapsedMs: number): void {
    const outcome = restoreOutcome(state, elapsedMs);
    if (outcome.failed) {
      this.warn(outcome.line);
    } else {
      this.info(outcome.line);
    }
    if (state.restore.phase !== 'restored') {
      for (const line of skippedKeyLines(state)) {
        this.info(line);
      }
    }
  }

  /**
   * The Gradle snapshot request --snapshot-encryption-key asks for, or undefined without it. With a
   * request the names and the key go to the instance itself instead of onto its spec.
   */
  protected gradleSnapshotRequestFromFlags(
    config: BuildSnapshotConfig | undefined,
  ): GradleSnapshotRequest | undefined {
    const encryptionKey = this.parsedFlags?.['snapshot-encryption-key'];
    if (typeof encryptionKey !== 'string' || !encryptionKey) return undefined;
    // Checked here rather than as exclusive flags, which would make --help read as if the key
    // excluded --snapshot-key too.
    if (this.parsedFlags?.['no-snapshot']) {
      throw new Error('--snapshot-encryption-key cannot be combined with --no-snapshot.');
    }
    if (this.parsedFlags?.['snapshot-ttl']) {
      throw new Error('--snapshot-ttl cannot be combined with --snapshot-encryption-key.');
    }
    return gradleSnapshotRequest(config, encryptionKey);
  }

  /**
   * Applies Gradle snapshot flags to a target a command is about to sync to. With
   * --snapshot-encryption-key the instance gets the names and the key, unless this run created it
   * and already sent them; without it, an existing instance gets its save key bound as before.
   */
  protected async applyGradleSnapshotToTarget(
    target: { id: string },
    gradleClient: GradleClient,
    flags: CacheFlags,
  ): Promise<void> {
    if (!this.parsedFlags?.['snapshot-encryption-key']) {
      return this.applyBuildCacheToTarget(target, parseSnapshotConfig(flags), 'gradle');
    }
    if (this.wasCreatedThisRun(target.id)) return;
    const request = this.gradleSnapshotRequestFromFlags(this.cacheConfigFromFlags('gradle'));
    if (request) await this.requestGradleSnapshot(target.id, gradleClient, request);
  }

  /**
   * Sends a Gradle instance its snapshot names and encryption key, and reports its restore. The
   * instance keeps them only in memory, so every command that works on it sends them again: the
   * same names are accepted, and a restarted instance gets them back. Its role gets the asset
   * permissions the names need first.
   */
  protected async requestGradleSnapshot(
    id: string,
    gradleClient: GradleClient,
    request: GradleSnapshotRequest,
  ): Promise<void> {
    await this.ensureInstancePermissions(id, gradleSnapshotPermissions(request));
    const start = Date.now();
    this.info('Restoring disk snapshot...');
    let state: SnapshotState;
    let lastPhase = '';
    let lastTenth = -1;
    try {
      state = await gradleClient.restoreSnapshot({
        ...request,
        onUpdate: (snapshot) => {
          // A line per phase, and one per tenth of the download once its size is known.
          const { phase, bytes, doneBytes } = snapshot.restore;
          if (phase === 'downloading' && bytes && doneBytes !== undefined) {
            const tenth = Math.floor((doneBytes / bytes) * 10);
            if (tenth !== lastTenth) {
              lastTenth = tenth;
              this.info(
                `Disk snapshot restore: downloading ${formatBytes(doneBytes)} of ${formatBytes(bytes)}`,
              );
            }
          } else if (phase !== lastPhase) {
            const line = restoreProgressLine(snapshot);
            if (line) this.info(line);
          }
          lastPhase = phase;
        },
      });
    } catch (err) {
      if (isDirectInstanceHttpError(err, 400) || isDirectInstanceHttpError(err, 409)) {
        this.error(`Disk snapshot: ${err.body.trim()}`);
      }
      throw err;
    }
    this.reportRestoreOutcome(state, Date.now() - start);
  }

  /**
   * The key --snapshot-encryption-key gives an Xcode sandbox, checked before anything is created.
   * Only a key typed on the command line counts: `lim run` takes the flag from
   * LIM_SNAPSHOT_ENCRYPTION_KEY for Gradle, and reading that variable for Xcode would switch existing
   * Xcode snapshots to encrypted ones without a word. A sandbox this run creates needs `cache`, the
   * disk snapshot the key encrypts.
   */
  protected xcodeSnapshotEncryptionKey(
    cache: BuildSnapshotConfig | undefined,
    { creates, flag = 'snapshot-encryption-key' }: { creates: boolean; flag?: string },
  ): string | undefined {
    const key = this.parsedFlags?.[flag];
    if (typeof key !== 'string' || !key) return undefined;
    const end = this.argv.indexOf('--');
    const typed = (end < 0 ? this.argv : this.argv.slice(0, end)).some(
      (arg) => arg === `--${flag}` || arg.startsWith(`--${flag}=`),
    );
    if (!typed) return undefined;
    if (creates && !wantsRestore(cache)) {
      throw new Error(
        `--${flag} needs a disk snapshot: pass --${flag.replace(
          'encryption-key',
          'key',
        )}, or run from a Git checkout the key derives from.`,
      );
    }
    checkSnapshotEncryptionKey(key);
    return key;
  }

  /**
   * Gives an Xcode sandbox the key of its encrypted disk snapshot and reports the restore. A restore
   * that failed on the key runs again with it, so the outcome printed is the one builds get. A
   * sandbox this run created that cannot take the key is deleted rather than left to build and
   * save its snapshot unencrypted. `owner` comes from a caller that tracks the sandbox itself: it
   * deletes a created one on any failure, and a reused one only when its image cannot take the
   * key, since another run may be using it.
   */
  protected async sendXcodeSnapshotKey(
    instance: XcodeInstance,
    encryptionKey: string,
    flag = '--snapshot-encryption-key',
    owner?: 'created' | 'reused',
  ): Promise<void> {
    const id = instance.metadata.id;
    const start = Date.now();
    this.info('Restoring disk snapshot...');
    let state: SnapshotState;
    let lastPhase = '';
    try {
      const xcode = await this.client.xcodeInstances.createClient({ instance, logLevel: 'warn' });
      state = await xcode.restoreSnapshot({
        encryptionKey,
        onUpdate: (snapshot) => {
          if (snapshot.restore.phase === lastPhase) return;
          lastPhase = snapshot.restore.phase;
          const line = restoreProgressLine(snapshot);
          if (line) this.info(line);
        },
      });
    } catch (err) {
      const deleted =
        owner === 'created' || (owner === 'reused' && err instanceof XcodeSnapshotRequestUnavailableError) ?
          await this.client.xcodeInstances.delete(id).then(
            () => true,
            () => false,
          )
        : await this.deleteCreatedInstance(id);
      const outcome = deleted ? ` Deleted Xcode sandbox ${id}.` : '';
      if (err instanceof XcodeSnapshotRequestUnavailableError) {
        this.error(
          `Xcode sandbox ${id} cannot take ${flag}: its image predates encrypted disk snapshots.${outcome}`,
        );
      }
      if (isDirectInstanceHttpError(err, 400) || isDirectInstanceHttpError(err, 409)) {
        this.error(`Disk snapshot: ${err.body.trim()}.${outcome}`);
      }
      throw err;
    }
    if (state.restore.phase === 'disabled') {
      // Nothing matched at create, so the sandbox has nothing to restore and cannot say why; director can.
      state = (await this.client.xcodeInstances.getCache(id).catch(() => undefined)) ?? state;
    }
    this.reportRestoreOutcome(state, Date.now() - start);
    const reason = state.restore.reason;
    if (state.restore.phase === 'failed' && (reason === 'key_missing' || reason === 'key_mismatch')) {
      this.warn(
        `Xcode sandbox ${id} saves no disk snapshot, so the stored one stays as it was. Check ${flag}.`,
      );
    }
  }

  /**
   * Applies cache flags to a target a command is about to build on. An instance this
   * invocation created already carries the whole configuration from its create, so all that is
   * left for an existing one is the destination key: restore keys and paths are settled when
   * the workspace directory is adopted and cannot be changed afterwards.
   */
  protected async applyBuildCacheToTarget(
    target: { id: string },
    cache: BuildSnapshotConfig | undefined,
    kind: SnapshotKind = 'xcode',
  ): Promise<void> {
    if (kind === 'xcode' && !this.wasCreatedThisRun(target.id)) {
      // A sandbox restarted since its create holds no key, so every command that names it sends it.
      const encryptionKey = this.xcodeSnapshotEncryptionKey(cache, { creates: false });
      if (encryptionKey) {
        await this.sendXcodeSnapshotKey(await this.client.xcodeInstances.get(target.id), encryptionKey);
      }
    }
    if (!cache || this.wasCreatedThisRun(target.id)) {
      return;
    }
    if (cache.restoreKeys || cache.paths) {
      this.info(
        kind === 'gradle' ?
          `Disk snapshot: instance ${target.id} already exists, so its restore keys stay as they were created.`
        : `Disk snapshot: instance ${target.id} already exists, so its restore keys and paths stay as they were created.`,
      );
    }
    let key = cache.key;
    if (!key && cache.ttlSeconds) {
      const state =
        kind === 'gradle' ?
          await this.client.gradleInstances.getSnapshot(target.id)
        : await this.client.xcodeInstances.getCache(target.id);
      // A derived key belongs to creation. Binding one here would start publishing from an
      // instance created without a save key, over whatever archive already uses that key.
      key = state.config?.key;
      if (!key) {
        this.warn(
          `Disk snapshot: instance ${target.id} has no save key, so --snapshot-ttl has no effect. Pass --snapshot-key to publish from it.`,
        );
      }
    }
    if (key) {
      await this.bindCacheKey(target.id, key, kind, cache.ttlSeconds);
    }
  }

  /**
   * Binds the sandbox to an Xcode version when the caller asked for one and the sandbox is on
   * another. The version is a property of the sandbox, not of this invocation: nothing is
   * remembered locally, and a later run without the flag keeps building with the switched
   * Xcode. Refusals from the daemon (not installed, busy) surface with its message.
   */
  protected async applyXcodeVersionToClient(
    target: XcodeTarget,
    xcodeClient: XcodeClient,
    requested: RequestedXcodeVersion | undefined,
  ): Promise<void> {
    if (!requested) return;
    // One round trip: the daemon answers alreadyBound for a no-op, before any busy check, so
    // the steady state (sandbox already on the preferred version) costs no switch and no 409.
    let result: XcodeSelectResult;
    try {
      result = await xcodeClient.setXcode(requested.version);
    } catch (err) {
      if (err instanceof XcodeSelectionUnsupportedError) {
        // A vanished sandbox must stay a NotFoundError (withAuth clears the cache and recreates),
        // not a claim that the daemon predates selection.
        const gone = await this.goneError(target);
        if (gone) throw gone;
        // The workspace preference is a standing wish, not this command's request: on a daemon
        // that cannot honour it, say so and build with what the sandbox has.
        if (requested.source === 'workspace') {
          this.warn(`${err.message} Building with the sandbox's current Xcode.`);
          return;
        }
        throw err;
      }
      const refusal = this.xcodeRefusal(err);
      if (!refusal) throw err;
      // A saved minor outlives the beta it named once the fleet retires it; the fix is a local
      // command, so name it. A flag is this command's own request and gets the daemon's words.
      if (refusal.status === 400 && requested.source === 'workspace') {
        this.error(
          `${refusal.message}. This workspace prefers Xcode ${requested.version}; pick an installed version with ` +
            '`lim xcode version set <version>` (a bare major such as 27 selects the GA) or drop the preference with ' +
            '`lim xcode version unset`.',
        );
      }
      this.error(refusal.message);
    }
    if (result.alreadyBound) return;
    const why = requested.source === 'workspace' ? " (this workspace's preference)" : '';
    this.info(
      `Sandbox now uses Xcode ${formatXcode(
        result.bound,
      )}${why}; the build state from the previous Xcode is invalidated, so the next build starts cold.`,
    );
  }

  /** Resolves a work-bound Xcode client and applies the requested (or preferred) Xcode to it. */
  protected async resolveXcodeClientForWork(
    target: XcodeTarget,
    requested: RequestedXcodeVersion | undefined,
  ) {
    const xcodeClient = await this.resolveXcodeClient(target);
    await this.applyXcodeVersionToClient(target, xcodeClient, requested);
    return xcodeClient;
  }

  /** resolveXcodeTarget, or undefined when nothing names a sandbox (no --id, env pin, or memory). */
  protected async tryResolveXcodeTarget(providedId: string | undefined): Promise<XcodeTarget | undefined> {
    if (!providedId && !this._overrideInstanceId && !envInstanceTarget('xcode') && !loadLastXcodeInstance()) {
      return undefined;
    }
    return this.resolveXcodeTarget(providedId);
  }

  protected notFound(id: string): NotFoundError {
    return new NotFoundError(404, { message: `Instance ${id} was not found` }, undefined, new Headers());
  }

  /**
   * Runs a /xcode call on a target. A remembered standalone sandbox that no longer exists is
   * forgotten (cache and daemon) and reported as undefined so the command takes its "no sandbox"
   * path.
   */
  protected async readXcodeSelectionOrForget<T>(
    target: XcodeTarget,
    call: () => Promise<T>,
  ): Promise<T | undefined> {
    try {
      return await call();
    } catch (err) {
      if (!(err instanceof XcodeSelectionUnsupportedError)) throw err;
      const gone = await this.goneError(target);
      if (!gone) throw err;
      if (this._lastResolvedXcodeSource !== 'memory') throw gone;
      stopDaemon(target.id);
      clearLastInstanceId(target.id);
      this.info(`Sandbox ${target.id} no longer exists; forgot it.`);
      return undefined;
    }
  }

  /**
   * The target named by --id, an env pin or the workspace memory, its Xcode client and GET
   * /xcode; undefined when nothing names a sandbox or the remembered one is gone.
   */
  protected async tryReadXcodeStatus(providedId: string | undefined) {
    const target = await this.tryResolveXcodeTarget(providedId);
    if (!target) return undefined;
    const client = await this.resolveXcodeClient(target);
    const status = await this.readXcodeSelectionOrForget(target, () => client.getXcode());
    return status ? { target, client, status } : undefined;
  }

  /** Save the workspace preference and switch its existing sandbox when available. */
  protected async setPreferredXcodeVersion(
    version: string,
    providedId?: string,
    renderJson: (result: unknown) => void = (result) => this.outputJson(result),
  ): Promise<void> {
    const previous = loadXcodeVersionPreference();
    // Keep the workspace preference on transient failures, but reject versions the node cannot provide.
    const record = () => {
      setXcodeVersionPreference(version);
      this.info(`Xcode ${version} is now the preferred version${this.scopeSuffix()}.`);
    };

    await this.withAuth(
      async () => {
        const target = await this.tryResolveXcodeTarget(providedId);
        let result: XcodeSelectResult | undefined;
        try {
          result =
            target ?
              await this.readXcodeSelectionOrForget(target, async () =>
                (await this.resolveXcodeClient(target)).setXcode(version),
              )
            : undefined;
        } catch (err) {
          const refusal = this.xcodeRefusal(err);
          if (refusal?.status === 400) {
            if (previous === version) {
              this.error(
                `${refusal.message}. This workspace already prefers Xcode ${version}; drop it with: lim xcode version unset`,
              );
            }
            this.error(
              `${refusal.message}. The workspace preference stays ${
                previous ? `Xcode ${previous}` : 'unset'
              }.`,
            );
          }
          record();
          if (refusal) this.error(`${refusal.message}. The next command switches the sandbox.`);
          throw err;
        }
        record();
        if (!target || !result) {
          if (this.isJsonEnabled()) renderJson({ preferred: version });
          else this.output(`No sandbox instance found${this.scopeSuffix()}; the next one uses it.`);
          return;
        }
        if (this.isJsonEnabled()) {
          renderJson({ instanceId: target.id, preferred: version, ...result });
          return;
        }
        const verb = result.alreadyBound ? 'already uses' : 'now uses';
        this.output(`Sandbox ${target.id} ${verb} Xcode ${formatXcode(result.bound)}`);
        if (result.derivedDataReset) {
          this.output('The build state from the previous Xcode is invalidated; the next build starts cold.');
        }
      },
      { createReplacement: false },
    );
  }

  /** setXcode with the daemon's own refusal message instead of the transport's wrapping. */
  protected async selectXcode(xcodeClient: XcodeClient, version: string): Promise<XcodeSelectResult> {
    return this.readXcodeSelection(() => xcodeClient.setXcode(version));
  }

  private async readXcodeSelection<T>(call: () => Promise<T>): Promise<T> {
    try {
      return await call();
    } catch (err) {
      const refusal = this.xcodeRefusal(err);
      if (refusal) this.error(refusal.message);
      throw err;
    }
  }

  /** The daemon's own words when it refused an Xcode selection (400 not available, 409 busy). */
  protected xcodeRefusal(err: unknown): { status: 400 | 409; message: string } | undefined {
    if (!isDirectInstanceHttpError(err, 400) && !isDirectInstanceHttpError(err, 409)) return undefined;
    let message = err.body;
    try {
      message = (JSON.parse(err.body) as { message?: string }).message ?? err.body;
    } catch {
      // not JSON: the raw body is the best we have
    }
    return { status: err.status as 400 | 409, message };
  }

  /**
   * Binds the key an existing instance publishes under. The build happens now and publication
   * only at termination, possibly long after this process is gone, so the key has to live on
   * the instance rather than in this invocation.
   */
  protected async bindCacheKey(
    instanceId: string,
    key: string,
    kind: SnapshotKind = 'xcode',
    ttlSeconds?: number,
  ): Promise<void> {
    const options = ttlSeconds === undefined ? undefined : { body: { key, ttlSeconds } };
    try {
      if (kind === 'gradle') {
        await this.client.gradleInstances.bindSnapshotKey(instanceId, key, options);
      } else {
        await this.client.xcodeInstances.bindCacheKey(instanceId, key, options);
      }
      this.info(`Disk snapshot: publishing this workspace under ${key} when the instance terminates.`);
    } catch (err) {
      if (err instanceof APIError && err.message.includes('no cache workspace')) {
        throw new Error(
          `${err.message}\n` +
            `Publishing needs the stable workspace directory an instance only gets at create: lim xcode create --snapshot-key ${key}`,
        );
      }
      throw err;
    }
  }

  /** Follows one product's disk snapshot stream, reporting both through the same state shape. */
  private async followSnapshotState(
    kind: SnapshotKind,
    instanceId: string,
    options: {
      side: 'restore' | 'save';
      onOpen?: () => void;
      onUpdate?: (state: SnapshotState) => void;
    },
  ): Promise<SnapshotFollowResult> {
    if (kind === 'gradle') {
      const result = await this.client.gradleInstances.followSnapshot(instanceId, options);
      return { state: result.snapshot, gone: result.gone };
    }
    const result = await this.client.xcodeInstances.followCache(instanceId, options);
    return { state: result.cache, gone: result.gone };
  }

  /**
   * Starts following an instance's disk snapshot publication before it is deleted, so a publication
   * that finishes quickly is still seen. Never rejects; the caller renders the result.
   */
  protected startCachePublicationFollow(
    instanceId: string,
    kind: SnapshotKind = 'xcode',
  ): CachePublicationWatch {
    const start = Date.now();
    let open = () => {};
    const opened = new Promise<void>((resolve) => {
      open = resolve;
    });
    const done = this.followSnapshotState(kind, instanceId, {
      side: 'save',
      onOpen: open,
      onUpdate: (cache) => {
        const line = saveProgressLine(cache);
        if (line) this.info(line);
      },
    }).then(
      (result): CachePublicationFollow => ({ start, result }),
      (error: unknown): CachePublicationFollow => ({ start, error }),
    );
    // A follow that ends without ever opening, on a 404 or a broken connection, must not leave
    // the deletion waiting on a subscription that is already over.
    return { opened: Promise.race([opened, done.then(() => {}), sleep(CACHE_FOLLOW_OPEN_TIMEOUT_MS)]), done };
  }

  /** Prints how a publication ended. Returns false when it did not publish what it should have. */
  protected async renderCachePublication(watch: CachePublicationWatch): Promise<boolean> {
    const followed = await watch.done;
    if ('error' in followed) {
      if (isSnapshotGoneError(followed.error)) {
        // Nothing was published under this instance's key that this command could have waited
        // for: the region had already let it go by the time the stream opened. Not a failure,
        // since a publication that was underway holds the instance until it finishes.
        this.info('The instance was already gone, so it had no disk snapshot publication to report.');
        return true;
      }
      this.info(
        `Could not follow the disk snapshot publication: ${
          followed.error instanceof Error ? followed.error.message : String(followed.error)
        }`,
      );
      return false;
    }
    const outcome = saveOutcome(followed.result.state, Date.now() - followed.start);
    this.info(outcome.line);
    return !outcome.failed;
  }

  /**
   * Best-effort delete of an instance THIS invocation auto-created, so a path
   * that creates an instance and then abandons it (e.g. it does not support RBE,
   * or a retried command fails) does not leak a billed server-side instance.
   * Deletes directly (not via withAuth) so a 404 during cleanup can't trigger
   * replacement creation, mirrors `deleteSim`, and never throws. No-op for an
   * instance we did not create (a user --id or a pre-existing cached one). The
   * decision lives in `deleteCreatedInstance` (unit-tested without the oclif
   * runtime); the delete itself dispatches on the id prefix.
   */
  protected deleteCreatedInstance(id: string | undefined): Promise<boolean> {
    return deleteCreatedInstance(
      this._instancesCreatedThisRun,
      id,
      async (instanceId) => {
        const resources = {
          gradle: this.client.gradleInstances,
          xcode: this.client.xcodeInstances,
          ios: this.client.iosInstances,
          android: this.client.androidInstances,
        } as const;
        // First, because a delete can also work when its answer is lost.
        this._instancesDeletedThisRun.add(instanceId);
        await resources[detectInstanceType(instanceId)].delete(instanceId);
      },
      (err) => this.debug(`best-effort delete of created instance ${id} failed:`, err),
    );
  }

  private getCommandParts(): string[] {
    return (this.id ?? '').split(/[: ]+/).filter(Boolean);
  }

  private xcodeTargetFromId(id: string): XcodeTarget {
    if (detectInstanceType(id) !== 'xcode') {
      throw new Error(`Expected an Xcode instance (sandbox_...), got ${id}`);
    }
    return loadXcodeInstanceCache(id) ?? { id, type: 'xcode' };
  }

  private androidInstanceFromId(id: string): LastAndroidInstance {
    const type = detectInstanceType(id);
    if (type !== 'android') {
      throw new Error(`Expected an Android instance, got ${id}`);
    }
    return loadAndroidInstanceCache(id) ?? { id, type: 'android' };
  }

  private iosInstanceFromId(id: string): LastIosInstance {
    const type = detectInstanceType(id);
    if (type !== 'ios') {
      throw new Error(`Expected an iOS instance, got ${id}`);
    }
    return loadIosInstanceCache(id) ?? { id, type: 'ios' };
  }

  // Creates a standalone Xcode instance plus a fresh simulator and attaches
  // them. Separate creation keeps the two lifecycles independent.
  // The simulator keeps the org-default inactivity timeout on purpose: a
  // build-scoped --inactivity-timeout (e.g. 3s) belongs to the build sandbox,
  // and a simulator carrying it would idle out before the build finishes.
  private async createSimulatorBackedXcodeInstance(): Promise<LastXcodeInstance> {
    const target = await this.createStandaloneXcodeInstance();
    let simulator: IosInstance;
    try {
      const xcodeClient = await this.resolveXcodeClient(target);
      // attachNewSimulator deletes the simulator itself when the attach fails.
      ({ simulator } = await xcodeClient.attachNewSimulator(this.autoCreateSimulator));
    } catch (err) {
      await this.deleteCreatedInstance(target.id);
      throw err;
    }
    this._instancesCreatedThisRun.add(simulator.metadata.id);
    registerCreatedInstance(simulator);
    return target;
  }

  private async createStandaloneXcodeInstance(): Promise<LastXcodeInstance> {
    const delegatedPermissions = delegatedPermissionsFromFlags(this.parsedFlags ?? {});
    const inactivityTimeout = this.autoCreateInactivityTimeout();
    const tunnel = this.autoCreateTunnel();
    const cache = this.cacheConfigFromFlags();
    const encryptionKey = this.xcodeSnapshotEncryptionKey(cache, { creates: true });
    const instance = await this.client.xcodeInstances.create({
      wait: true,
      spec: {
        role: { permissions: delegatedPermissions ?? [] },
        ...(inactivityTimeout && { inactivityTimeout }),
        ...(tunnel && { tunnel }),
        ...(cache ? { cache } : {}),
      },
    });
    this._instancesCreatedThisRun.add(instance.metadata.id);
    registerCreatedInstance(instance);
    if (encryptionKey) {
      await this.sendXcodeSnapshotKey(instance, encryptionKey);
    } else if (wantsRestore(cache)) {
      await this.awaitCacheRestore(instance.metadata.id);
    }
    const target = loadLastXcodeInstance();
    if (!target) {
      throw new Error(
        `Created Xcode instance ${instance.metadata.id}, but failed to load it from local cache.`,
      );
    }
    return target;
  }

  protected resolveMacosTarget(providedId: string | undefined): LastMacosInstance {
    return this.resolveDesktopTarget('macos', providedId, envInstanceTarget('macos'), loadLastMacosInstance);
  }

  protected resolveWindowsTarget(providedId: string | undefined): LastWindowsInstance {
    return this.resolveDesktopTarget(
      'windows',
      providedId,
      envInstanceTarget('windows'),
      loadLastWindowsInstance,
    );
  }

  protected resolveChromeTarget(providedId: string | undefined): LastChromeInstance {
    return this.resolveDesktopTarget(
      'chrome',
      providedId,
      envInstanceTarget('chrome'),
      loadLastChromeInstance,
    );
  }

  /** The macOS, Windows or Chrome instance a command targets: --id, or the last one created here. */
  protected resolvePlatformTarget(
    platform: DesktopPlatform,
    providedId: string | undefined,
  ): LastMacosInstance | LastWindowsInstance;
  protected resolvePlatformTarget(
    platform: ScreenPlatform,
    providedId: string | undefined,
  ): LastMacosInstance | LastWindowsInstance | LastChromeInstance;
  protected resolvePlatformTarget(
    platform: ScreenPlatform,
    providedId: string | undefined,
  ): LastMacosInstance | LastWindowsInstance | LastChromeInstance {
    if (platform === 'chrome') return this.resolveChromeTarget(providedId);
    return platform === 'macos' ? this.resolveMacosTarget(providedId) : this.resolveWindowsTarget(providedId);
  }

  /** A client for the macOS, Windows or Chrome instance a command targets. */
  protected resolvePlatformClient(
    platform: DesktopPlatform,
    providedId: string | undefined,
  ): Promise<{ id: string; client: MacosClient | WindowsClient }>;
  protected resolvePlatformClient(
    platform: ScreenPlatform,
    providedId: string | undefined,
  ): Promise<{ id: string; client: MacosClient | WindowsClient | ChromeClient }>;
  protected resolvePlatformClient(
    platform: ScreenPlatform,
    providedId: string | undefined,
  ): Promise<{ id: string; client: MacosClient | WindowsClient | ChromeClient }> {
    if (platform === 'chrome') return this.resolveChromeClient(providedId);
    return platform === 'macos' ? this.resolveMacosClient(providedId) : this.resolveWindowsClient(providedId);
  }

  // macOS, Windows and Chrome commands never create an instance on their own, so a target is an
  // explicit id, the instance LIM_<PLATFORM>_INSTANCE_URL and LIM_<PLATFORM>_INSTANCE_TOKEN
  // pin, or the last instance of that platform created or set in this workspace.
  private resolveDesktopTarget<T extends LastMacosInstance | LastWindowsInstance | LastChromeInstance>(
    type: T['type'],
    providedId: string | undefined,
    envTarget: T | null,
    loadLast: () => T | null,
  ): T {
    const label = desktopLabels[type];
    const id = this._overrideInstanceId ?? providedId;
    if (id) {
      if (!id.startsWith(`${type}_`)) {
        throw new Error(`Expected a ${label} instance, got ${id}`);
      }
      this._lastResolvedInstanceId = id;
      // A pinned instance keeps its credentials when named by id, so it stays keyless.
      if (envTarget?.id === id) return envTarget;
      const last = loadLast();
      if (last?.id === id && last.apiUrl && last.token) return last;
      return { id, type } as T;
    }
    if (envTarget) {
      this._lastResolvedInstanceId = envTarget.id;
      return envTarget;
    }
    const target = loadLast();
    if (!target) {
      throw new Error(
        `No instance ID provided and no recent ${label} instance found${this.scopeSuffix()}.\n` +
          `Provide an instance ID, create one first with: lim ${type} create, or pin one with: lim ${type} set-instance`,
      );
    }
    this._lastResolvedInstanceId = target.id;
    return target;
  }

  /** A client for the macOS instance a command targets: --id, or the last one created here. */
  protected async resolveMacosClient(
    providedId: string | undefined,
  ): Promise<{ id: string; client: MacosClient }> {
    const target = this.resolveMacosTarget(providedId);
    return { id: target.id, client: await this.connectDesktopClient(target, this.client.macosInstances) };
  }

  /**
   * Runs a call on the macOS instance a command targets through the background WebSocket daemon,
   * as iOS and Android commands do, so repeated commands share one connection. `command` names
   * the daemon's call and `args` are its client method's arguments. Falls back to `direct` on a
   * fresh client when the daemon is off or cannot start.
   */
  protected async runMacosCommand<T>(
    providedId: string | undefined,
    command: string,
    args: unknown[],
    direct: (client: MacosClient) => Promise<T>,
    timeoutMs?: number,
  ): Promise<{ id: string; result: T }> {
    const target = this.resolveMacosTarget(providedId);
    if (await ensureDaemonSession(target)) {
      try {
        return {
          id: target.id,
          result: (await sendSessionCommand(target.id, command, args, timeoutMs)) as T,
        };
      } catch (err) {
        // A daemon an older CLI started does not know newer commands; connect directly instead.
        if (!(err instanceof Error) || err.message !== `Unknown command: ${command}`) throw err;
      }
    }
    const client = await this.connectDesktopClient(target, this.client.macosInstances);
    return { id: target.id, result: await direct(client) };
  }

  /** {@link runMacosCommand} for commands both desktop platforms share; Windows has no daemon. */
  protected async runPlatformCommand<T>(
    platform: DesktopPlatform,
    providedId: string | undefined,
    command: string,
    args: unknown[],
    direct: (client: MacosClient | WindowsClient) => Promise<T>,
    timeoutMs?: number,
  ): Promise<{ id: string; result: T }> {
    if (platform === 'macos') return this.runMacosCommand(providedId, command, args, direct, timeoutMs);
    const { id, client } = await this.resolveWindowsClient(providedId);
    return { id, result: await direct(client) };
  }

  /** A client for the Windows instance a command targets: --id, or the last one created here. */
  protected async resolveWindowsClient(
    providedId: string | undefined,
  ): Promise<{ id: string; client: WindowsClient }> {
    const target = this.resolveWindowsTarget(providedId);
    return { id: target.id, client: await this.connectDesktopClient(target, this.client.windowsInstances) };
  }

  /** A client for the Chrome instance a command targets: --id, or the last one created here. */
  protected async resolveChromeClient(
    providedId: string | undefined,
  ): Promise<{ id: string; client: ChromeClient }> {
    const target = this.resolveChromeTarget(providedId);
    return { id: target.id, client: await this.connectDesktopClient(target, this.client.chromeInstances) };
  }

  private async connectDesktopClient<C extends { disconnect(): void }>(
    target: LastMacosInstance | LastWindowsInstance | LastChromeInstance,
    instances: {
      get(
        id: string,
        lookup?: typeof instanceLookupOptions,
      ): Promise<{ status: { apiUrl?: string; token?: string } }>;
      createClient(params: { apiUrl: string; token: string | TokenSource; logLevel: 'warn' }): Promise<C>;
    },
  ): Promise<C> {
    const { apiUrl, token } = await this.desktopConnection(target, instances);
    const client = await instances.createClient({
      apiUrl,
      token: renewingToken(
        target,
        token,
        async (lookup) =>
          (await this.desktopConnection({ ...target, token: undefined }, instances, lookup)).token,
      ),
      logLevel: 'warn',
    });
    this.desktopClients.push(client);
    return client;
  }

  /** A macOS, Windows or Chrome instance's apiUrl and token, from the cache or, failing that, the API. */
  protected async desktopConnection(
    target: LastMacosInstance | LastWindowsInstance | LastChromeInstance,
    instances: {
      get(
        id: string,
        lookup?: typeof instanceLookupOptions,
      ): Promise<{ status: { apiUrl?: string; token?: string } }>;
    },
    lookup?: typeof instanceLookupOptions,
  ): Promise<{ apiUrl: string; token: string }> {
    let apiUrl = target.apiUrl;
    let token = target.token;
    if (!apiUrl || !token) {
      const instance = await instances.get(target.id, lookup);
      apiUrl = instance.status.apiUrl;
      token = instance.status.token;
      // A remembered instance keeps them, as iOS and Android do, so its next command can start the daemon.
      if (apiUrl && token) saveConnection(target.id, { apiUrl, token });
    }
    if (!apiUrl || !token) {
      const label = desktopLabels[target.type];
      throw new Error(
        `${label} instance ${target.id} is not ready yet. Check it with: lim ${target.type} get ${target.id}`,
      );
    }
    return { apiUrl, token };
  }

  /** Desktop and Chrome clients this command opened; their signaling sockets close when it finishes. */
  private desktopClients: Array<{ disconnect(): void }> = [];

  protected override async finally(error: Error | undefined): Promise<any> {
    for (const client of this.desktopClients.splice(0)) client.disconnect?.();
    return super.finally(error);
  }

  protected gradleTargetFromId(id: string): LastGradleInstance {
    if (detectInstanceType(id) !== 'gradle') {
      throw new Error(`Expected a gradle instance, got ${id}`);
    }
    return loadGradleInstanceCache(id) ?? { id, type: 'gradle' };
  }

  // Resolves the gradle target from an explicit id (or run override) or the
  // remembered last-used instance, recording the bookkeeping the self-heal
  // path relies on. Returns null when neither is available; callers decide
  // whether that is an error (get/delete) or a create trigger (build).
  private tryResolveGradleTarget(providedId: string | undefined): LastGradleInstance | null {
    this._lastResolvedExpectedType = 'gradle';
    const id = this._overrideInstanceId ?? providedId;
    if (id) {
      const target = this.gradleTargetFromId(id);
      this._lastResolvedInstanceId = target.id;
      return target;
    }
    // An env-pinned target is as explicit as --id: creation-time settings
    // cannot apply to it, so they error instead of silently auto-creating a
    // fresh billed instance while the pin is ignored.
    const envTarget = envInstanceTarget('gradle');
    if (envTarget) {
      if (this.autoCreateInactivityTimeout()) {
        throw new Error(
          '--inactivity-timeout controls a newly created instance and cannot be combined with an instance pinned by LIM_GRADLE_INSTANCE_URL.',
        );
      }
      this._lastResolvedInstanceId = envTarget.id;
      return envTarget;
    }
    const target = loadLastGradleInstance();
    if (target) {
      this._lastResolvedInstanceId = target.id;
      this._replaceableInstanceIds.add(target.id);
      return target;
    }
    return null;
  }

  protected resolveGradleTarget(providedId: string | undefined): LastGradleInstance {
    const target = this.tryResolveGradleTarget(providedId);
    if (!target) {
      throw new Error(
        `No instance ID provided and no recent gradle instance found${this.scopeSuffix()}.\n` +
          'Provide an instance ID or create one first with: lim gradle create',
      );
    }
    return target;
  }

  protected async resolveGradleTargetOrCreate(providedId: string | undefined): Promise<LastGradleInstance> {
    const roleFlag = creationPermissionFlag(this.parsedFlags);
    if (roleFlag && (providedId || envInstanceTarget('gradle'))) {
      throw new Error(
        `${roleFlag} applies at instance creation. An existing instance keeps its delegated permissions.`,
      );
    }
    const tunnel = this.creationTunnel('gradle', providedId);

    const target = this.tryResolveGradleTarget(providedId);
    // Uploads keep the selected workspace; permissions do not select an instance.
    // A remembered instance serves --tunnel only when it names the same tunnel.
    if (
      target &&
      (this._overrideInstanceId ||
        providedId ||
        envInstanceTarget('gradle') ||
        (!this.autoCreateInactivityTimeout() && (!tunnel || target.spec?.tunnel === tunnel)))
    ) {
      return target;
    }

    if (!this.shouldAutoCreateOnNotFound()) {
      throw new Error(
        'No gradle target found.\n' +
          'Create one first with: lim gradle create, provide --id, or rerun without --no-create.',
      );
    }

    const replacement = await this.createStandaloneGradleInstance();
    this.info(
      target ?
        `Created instance ${replacement.id}.`
      : `No recent gradle target found. Created instance ${replacement.id}.`,
    );
    this._lastResolvedInstanceId = replacement.id;
    return replacement;
  }

  protected async resolveGradleClient(target: LastGradleInstance) {
    return this.client.gradleInstances.createClient({
      ...(await this.resolveBuildConnection(target, this.client.gradleInstances)),
      instanceId: target.id,
      logLevel: this.shouldSuppressInfo() ? 'warn' : 'info',
    });
  }

  protected async resolveBuildToolClient(
    platform: 'xcode' | 'gradle',
    id?: string,
    mode: 'work' | 'existing' = 'work',
  ) {
    if (platform === 'gradle') {
      const target =
        mode === 'existing' ? this.resolveGradleTarget(id) : await this.resolveGradleTargetOrCreate(id);
      return { target, client: await this.resolveGradleClient(target) };
    }
    const target =
      mode === 'existing' ? await this.resolveXcodeTarget(id) : await this.resolveXcodeTargetOrCreate(id);
    return {
      target,
      client:
        mode === 'existing' ?
          await this.resolveXcodeClient(target)
        : await this.resolveXcodeClientForWork(target, resolveRequestedXcodeVersion(undefined)),
    };
  }

  private async createStandaloneGradleInstance(): Promise<LastGradleInstance> {
    const delegatedPermissions = delegatedPermissionsFromFlags(this.parsedFlags ?? {});
    const inactivityTimeout = this.autoCreateInactivityTimeout();
    const tunnel = this.autoCreateTunnel();
    const config = this.cacheConfigFromFlags('gradle');
    const request = this.gradleSnapshotRequestFromFlags(config);
    const snapshot = request ? undefined : gradleSnapshotConfig(config);
    const instance = await this.client.gradleInstances.create({
      wait: true,
      spec: {
        role: {
          permissions: [
            ...(delegatedPermissions ?? []),
            ...(request ? gradleSnapshotPermissions(request) : []),
          ],
        },
        ...(inactivityTimeout && { inactivityTimeout }),
        ...(tunnel && { tunnel }),
        ...(snapshot ? { snapshot } : {}),
      },
    });
    this._instancesCreatedThisRun.add(instance.metadata.id);
    // The save path builds the record from the instance we just created, so
    // the returned union member is necessarily the gradle shape.
    const target = registerCreatedInstance(instance) as LastGradleInstance;
    if (request) {
      await this.requestGradleSnapshot(instance.metadata.id, await this.resolveGradleClient(target), request);
    } else if (wantsRestore(snapshot)) {
      await this.awaitCacheRestore(instance.metadata.id, 'gradle');
    }
    return target;
  }
}
