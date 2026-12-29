import Limrun, {
  createInstanceClient,
  heapDump,
  Ios,
  memoryReport,
  streamBatteryEstimate,
  streamPerformance,
  type AdbShellResult,
  type BatteryStreamHandlers,
  type HeapDumpOptions,
  type InstanceClient,
  type MemoryReport,
  type MemoryReportOptions,
  type PerformanceStreamHandlers,
} from '@limrun/api';
import { instanceToken } from '@limrun/api/instance-token';
import { isSessionActive, sendCommand } from './daemon-client';
import { loadState, saveState, spawnSessionDaemon } from './daemon';
import {
  saveInstanceCache,
  type LastAndroidInstance,
  type LastIosInstance,
  type LastMacosInstance,
} from './config';
import { tokenExpired } from './signed-token';

export type InstanceType = 'android' | 'ios' | 'xcode' | 'gradle';

export interface ResolvedAndroidInstanceClient {
  type: 'android';
  client: InstanceClient;
  disconnect: () => void;
  /** True if the client is backed by a daemon session (don't disconnect). */
  isSession: boolean;
}

export interface ResolvedIosInstanceClient {
  type: 'ios';
  client: Ios.InstanceClient;
  disconnect: () => void;
  /** True if the client is backed by a daemon session (don't disconnect). */
  isSession: boolean;
}

export function detectInstanceType(id: string): InstanceType {
  const prefix = id.split('_')[0];
  if (prefix === 'android') return 'android';
  if (prefix === 'ios') return 'ios';
  if (prefix === 'xcode' || prefix === 'sandbox') return 'xcode';
  if (prefix === 'gradle') return 'gradle';
  throw new Error(
    `Cannot detect instance type from ID "${id}". Expected prefix "android_", "ios_", "xcode_", "sandbox_", or "gradle_".`,
  );
}

let sessionAutoStart = { enabled: true, silent: false };

/** Configure daemon auto-start for this invocation; wired from the --daemon and --json flags. */
export function setSessionAutoStart(config: { enabled: boolean; silent?: boolean }): void {
  sessionAutoStart = { enabled: config.enabled, silent: config.silent ?? false };
}

/** Injectable for tests. */
type SpawnFn = typeof spawnSessionDaemon;

/** Where an instance answers and the token it accepts, as the API returns them. */
type InstanceConnection = Omit<LastAndroidInstance, 'id' | 'type' | 'metadata' | 'spec' | 'status'>;

/**
 * Gives a running daemon whose token expired the connection to use the next time it connects. One
 * with a valid token keeps its own, which may be a target set by hand. The token goes with its own
 * URLs, so it is never sent to another host.
 */
function renewDaemonState(id: string, { apiUrl, token, adbWebSocketUrl }: InstanceConnection): void {
  const state = isSessionActive(id) ? loadState(id) : null;
  if (!state || !tokenExpired(state.token)) return;
  if (!apiUrl || !token || tokenExpired(token)) return;
  saveState(id, { ...state, apiUrl, token, adbUrl: adbWebSocketUrl });
}

/** Remembers a connection the API returned, for later commands and for the instance's daemon. */
export function saveConnection(id: string, connection: InstanceConnection): void {
  saveInstanceCache(id, connection);
  renewDaemonState(id, connection);
}

async function daemonConnected(id: string): Promise<boolean> {
  try {
    const status = (await sendCommand(id, 'status')) as { connected?: boolean };
    return status.connected === true;
  } catch {
    return false;
  }
}

/**
 * Ensure a daemon session exists for the target so the command can use the
 * ~50ms Unix-socket path, starting one if needed. Returns false when the
 * command should fall back to a direct WebSocket instead: auto-start disabled,
 * credentials not known yet or expired (the direct path fetches and saves them,
 * so the next command uses the daemon), or the daemon failed to start.
 */
export async function ensureDaemonSession(
  target: LastAndroidInstance | LastIosInstance | LastMacosInstance,
  spawnFn: SpawnFn = spawnSessionDaemon,
): Promise<boolean> {
  if (isSessionActive(target.id)) {
    const state = loadState(target.id);
    if (!state || !tokenExpired(state.token)) return true;
    // An open connection outlives its token. Without one, connecting directly renews the token.
    if (!target.token) return daemonConnected(target.id);
    renewDaemonState(target.id, target);
    return true;
  }
  if (!sessionAutoStart.enabled) return false;
  if (!target.apiUrl || !target.token) return false;

  try {
    await spawnFn({
      instanceId: target.id,
      instanceType: target.type,
      apiUrl: target.apiUrl,
      adbUrl: target.type === 'android' ? target.adbWebSocketUrl : undefined,
      token: target.token,
    });
  } catch (err) {
    if (!sessionAutoStart.silent) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`Could not start WebSocket daemon for ${target.id} (${message}); connecting directly.`);
    }
    return false;
  }

  if (!sessionAutoStart.silent) {
    console.error(`WebSocket daemon started for ${target.id}.`);
  }
  return true;
}

/**
 * Send a command via the daemon session for the given instance ID.
 */
export function sendSessionCommand(
  instanceId: string,
  command: string,
  args: unknown[] = [],
  timeoutMs?: number,
): Promise<unknown> {
  return sendCommand(instanceId, command, args, timeoutMs, sessionAutoStart.silent);
}

export async function getAndroidInstanceClient(
  lim: Limrun,
  target: LastAndroidInstance,
  options: { adbPath?: string } = {},
): Promise<ResolvedAndroidInstanceClient> {
  if (target.apiUrl && target.token) {
    const client = await createInstanceClient({
      apiUrl: target.apiUrl,
      adbUrl: target.adbWebSocketUrl,
      token: target.token,
      adbPath: options.adbPath,
      logLevel: sessionAutoStart.silent ? 'warn' : 'info',
    });
    return { type: 'android', client, disconnect: () => client.disconnect(), isSession: false };
  }

  const instance = await lim.androidInstances.get(target.id);
  const apiUrl = instance.status.apiUrl;
  const token = instanceToken(instance);
  if (!apiUrl) {
    throw new Error(`Android instance ${target.id} does not have an apiUrl. Is it ready?`);
  }
  saveConnection(instance.metadata.id, {
    apiUrl,
    adbWebSocketUrl: instance.status.adbWebSocketUrl,
    token,
    endpointWebSocketUrl: instance.status.endpointWebSocketUrl,
    mcpUrl: instance.status.mcpUrl,
    signedStreamUrl: instance.status.signedStreamUrl,
    targetHttpPortUrlPrefix: instance.status.targetHttpPortUrlPrefix,
  });
  const client = await createInstanceClient({
    apiUrl,
    adbUrl: instance.status.adbWebSocketUrl,
    token,
    adbPath: options.adbPath,
    logLevel: sessionAutoStart.silent ? 'warn' : 'info',
  });
  return { type: 'android', client, disconnect: () => client.disconnect(), isSession: false };
}

/**
 * Runs one simctl command on an iOS instance and collects its output, for commands that
 * print the result once instead of streaming it.
 */
export async function runIosSimctl(
  lim: Limrun,
  target: LastIosInstance,
  args: string[],
  opts: Ios.SimctlOptions = {},
): Promise<{ code: number; stdout: string; stderr: string }> {
  const { client, disconnect } = await getIosInstanceClient(lim, target);
  try {
    return await client.simctl(args, opts).wait();
  } finally {
    disconnect();
  }
}

/** Runs one shell command on an Android instance over a client opened for it. */
export async function runAndroidAdbShell(
  lim: Limrun,
  target: LastAndroidInstance,
  command: string,
  args: string[],
): Promise<AdbShellResult> {
  const { client, disconnect } = await getAndroidInstanceClient(lim, target);
  try {
    return await client.adbShell(command, args);
  } finally {
    disconnect();
  }
}

/** Where an iOS instance's daemon answers, and the token it accepts. */
export type IosConnection = Ios.InstanceAddress;

/** The instance's apiUrl and token, from the cache or, failing that, the API (which refills the cache). */
export async function resolveIosConnection(lim: Limrun, target: LastIosInstance): Promise<IosConnection> {
  if (target.apiUrl && target.token) return { apiUrl: target.apiUrl, token: target.token };
  const instance = await lim.iosInstances.get(target.id);
  const apiUrl = instance.status.apiUrl;
  const token = instanceToken(instance);
  if (!apiUrl) {
    throw new Error(`iOS instance ${target.id} does not have an apiUrl. Is it ready?`);
  }
  saveConnection(instance.metadata.id, {
    apiUrl,
    token,
    endpointWebSocketUrl: instance.status.endpointWebSocketUrl,
    mcpUrl: instance.status.mcpUrl,
    signedStreamUrl: instance.status.signedStreamUrl,
    targetHttpPortUrlPrefix: instance.status.targetHttpPortUrlPrefix,
  });
  return { apiUrl, token };
}

export async function getIosInstanceClient(
  lim: Limrun,
  target: LastIosInstance,
): Promise<ResolvedIosInstanceClient> {
  const client = await Ios.createInstanceClient({
    ...(await resolveIosConnection(lim, target)),
    logLevel: sessionAutoStart.silent ? 'warn' : 'info',
  });
  return { type: 'ios', client, disconnect: () => client.disconnect(), isSession: false };
}

/** Tails an iOS instance's performance samples over SSE alone; reading them needs no control WebSocket. */
export function streamIosPerformance(
  connection: IosConnection,
  handlers: Ios.PerformanceStreamHandlers,
): () => void {
  return Ios.streamPerformance({ ...connection, ...handlers });
}

/** Samples an iOS app's call stacks over HTTP alone; profiling needs no control WebSocket. */
export function sampleIosStacks(
  connection: IosConnection,
  options: Ios.SampleStacksOptions,
): Promise<Ios.StackSample> {
  return Ios.sampleStacks({ ...options, ...connection });
}

/** Reports an iOS app's memory over HTTP alone; profiling needs no control WebSocket. */
export function reportIosMemory(
  connection: IosConnection,
  options: Ios.MemoryReportOptions,
): Promise<Ios.MemoryReport> {
  return Ios.memoryReport({ ...options, ...connection });
}

/** Where an Android instance's runtime answers, and the token it accepts. */
export type AndroidConnection = { apiUrl: string; token: string };

/** The instance's apiUrl and token, from the cache or, failing that, the API (which refills the cache). */
export async function resolveAndroidConnection(
  lim: Limrun,
  target: LastAndroidInstance,
): Promise<AndroidConnection> {
  if (target.apiUrl && target.token) return { apiUrl: target.apiUrl, token: target.token };
  const instance = await lim.androidInstances.get(target.id);
  const apiUrl = instance.status.apiUrl;
  const token = instanceToken(instance);
  if (!apiUrl) {
    throw new Error(`Android instance ${target.id} does not have an apiUrl. Is it ready?`);
  }
  saveConnection(instance.metadata.id, {
    apiUrl,
    adbWebSocketUrl: instance.status.adbWebSocketUrl,
    token,
    endpointWebSocketUrl: instance.status.endpointWebSocketUrl,
    mcpUrl: instance.status.mcpUrl,
    signedStreamUrl: instance.status.signedStreamUrl,
    targetHttpPortUrlPrefix: instance.status.targetHttpPortUrlPrefix,
  });
  return { apiUrl, token };
}

/** Tails an Android instance's performance samples over SSE alone; reading them needs no control WebSocket. */
export function streamAndroidPerformance(
  connection: AndroidConnection,
  handlers: PerformanceStreamHandlers,
): () => void {
  return streamPerformance({ ...connection, ...handlers });
}

/** Reports an Android app's memory over HTTP alone; profiling needs no control WebSocket. */
export function reportAndroidMemory(
  connection: AndroidConnection,
  options: MemoryReportOptions,
): Promise<MemoryReport> {
  return memoryReport({ ...options, ...connection });
}

/** Saves an Android app's Java heap over HTTP alone; profiling needs no control WebSocket. */
export function dumpAndroidHeap(
  connection: AndroidConnection,
  localPath: string,
  options: HeapDumpOptions,
): Promise<void> {
  return heapDump(localPath, { ...options, ...connection });
}

/** Tails an Android instance's battery estimate over SSE alone. */
export function streamAndroidBatteryEstimate(
  connection: AndroidConnection,
  handlers: BatteryStreamHandlers,
): () => void {
  return streamBatteryEstimate({ ...connection, ...handlers });
}
