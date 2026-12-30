import crypto from 'crypto';
import {
  type LastAndroidInstance,
  type LastChromeInstance,
  type LastGradleInstance,
  type LastIosInstance,
  type LastMacosInstance,
  type LastWindowsInstance,
  type LastXcodeInstance,
} from './config';
import { type InstanceType } from './instance-client-factory';
import { signedTokenClaims } from './signed-token';

export type ManualInstanceRecord =
  | LastAndroidInstance
  | LastIosInstance
  | LastXcodeInstance
  | LastGradleInstance
  | LastMacosInstance
  | LastWindowsInstance
  | LastChromeInstance;

// The instance types set-instance can pin. macOS, Windows and Chrome instances take no
// daemon session, so they sit outside InstanceType's client dispatch.
export type ManualInstanceType = InstanceType | 'macos' | 'windows' | 'chrome';

// TID prefixes an instance of each type can carry. Xcode instances appear
// both standalone (xcode_) and as sandboxes nested in iOS instances (sandbox_).
const ID_PREFIXES: Record<ManualInstanceType, string[]> = {
  ios: ['ios'],
  android: ['android'],
  xcode: ['xcode', 'sandbox'],
  gradle: ['gradle'],
  macos: ['macos'],
  windows: ['windows'],
  chrome: ['chrome'],
};

/** The type an instance ID's prefix names, if any. */
export function instanceTypeFromId(id: string): ManualInstanceType | undefined {
  const types = Object.keys(ID_PREFIXES) as ManualInstanceType[];
  return types.find((type) => ID_PREFIXES[type].some((prefix) => id.startsWith(`${prefix}_`)));
}

/**
 * The instance id named by a signed token's scopes, if any. Signed tokens are
 * JWTs whose payload carries scopes shaped <resource>:<instance-tid>:<action>,
 * so the token itself tells which instance it opens. Decoded without
 * verification: the id is local bookkeeping, the router does the real check.
 * Legacy opaque tokens and wildcard scopes yield undefined.
 */
export function instanceIdFromToken(token: string, type: ManualInstanceType): string | undefined {
  const payload = signedTokenClaims(token);
  if (!payload) return undefined;
  const scopes = payload['scopes'];
  if (!Array.isArray(scopes)) return undefined;
  for (const raw of scopes) {
    if (typeof raw !== 'string') continue;
    const segments = raw.split(':');
    if (segments.length !== 3) continue;
    const [resource, id] = segments;
    if (resource !== type || !id || id === '*') continue;
    if (instanceTypeFromId(id) === type) return id;
  }
  return undefined;
}

/**
 * A deterministic local handle for an instance whose token names no id (legacy
 * opaque tokens, wildcard scopes). Hashing the apiUrl keeps re-runs idempotent:
 * the same instance maps to the same record and daemon session. The type
 * prefix keeps prefix-based dispatch (detectInstanceType) working.
 */
export function syntheticInstanceId(type: ManualInstanceType, apiUrl: string): string {
  const hash = crypto.createHash('sha1').update(apiUrl).digest('hex').slice(0, 12);
  return `${type}_local_${hash}`;
}

export interface ManualInstanceInput {
  type: ManualInstanceType;
  apiUrl: string;
  token: string;
  adbWebSocketUrl?: string;
}

/**
 * A last-instance record built from just apiUrl + token, the minimum needed
 * for direct instance control without a management API key.
 */
export function buildManualInstanceRecord(input: ManualInstanceInput): ManualInstanceRecord {
  const id = instanceIdFromToken(input.token, input.type) ?? syntheticInstanceId(input.type, input.apiUrl);
  switch (input.type) {
    case 'android':
      return {
        id,
        type: 'android',
        apiUrl: input.apiUrl,
        token: input.token,
        ...(input.adbWebSocketUrl ? { adbWebSocketUrl: input.adbWebSocketUrl } : {}),
      };
    case 'ios':
      return { id, type: 'ios', apiUrl: input.apiUrl, token: input.token };
    case 'xcode':
      return { id, type: 'xcode', apiUrl: input.apiUrl, token: input.token };
    case 'gradle':
      return { id, type: 'gradle', apiUrl: input.apiUrl, token: input.token };
    case 'macos':
      return { id, type: 'macos', apiUrl: input.apiUrl, token: input.token };
    case 'windows':
      return { id, type: 'windows', apiUrl: input.apiUrl, token: input.token };
    case 'chrome':
      return { id, type: 'chrome', apiUrl: input.apiUrl, token: input.token };
  }
}

function envVarName(type: ManualInstanceType, suffix: 'URL' | 'TOKEN' | 'ADB_URL'): string {
  return `LIM_${type.toUpperCase()}_INSTANCE_${suffix}`;
}

/**
 * The ambient target pinned by LIM_<TYPE>_INSTANCE_URL + LIM_<TYPE>_INSTANCE_TOKEN,
 * or null when either is missing. Built in memory and never persisted, so the
 * environment fully defines the target per process — a parent hands a sandboxed
 * agent two env vars and every command just works, no set-instance needed.
 */
export function envInstanceTarget(type: 'ios'): LastIosInstance | null;
export function envInstanceTarget(type: 'android'): LastAndroidInstance | null;
export function envInstanceTarget(type: 'xcode'): LastXcodeInstance | null;
export function envInstanceTarget(type: 'gradle'): LastGradleInstance | null;
export function envInstanceTarget(type: 'macos'): LastMacosInstance | null;
export function envInstanceTarget(type: 'windows'): LastWindowsInstance | null;
export function envInstanceTarget(type: 'chrome'): LastChromeInstance | null;
export function envInstanceTarget(type: ManualInstanceType): ManualInstanceRecord | null;
export function envInstanceTarget(type: ManualInstanceType): ManualInstanceRecord | null {
  const apiUrl = process.env[envVarName(type, 'URL')]?.trim();
  const token = process.env[envVarName(type, 'TOKEN')]?.trim();
  if (!apiUrl || !token) return null;
  const adbWebSocketUrl = type === 'android' ? process.env[envVarName(type, 'ADB_URL')]?.trim() : undefined;
  return buildManualInstanceRecord({ type, apiUrl, token, ...(adbWebSocketUrl ? { adbWebSocketUrl } : {}) });
}
