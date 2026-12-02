import type { SecretMetadata } from '@limrun/api/resources/secrets';

export interface SecretFilterFlags {
  name?: string;
  type?: string;
  metadata?: string[];
}

export interface SecretFilter {
  /** Exact name the server can filter on, when the name has no wildcards. */
  serverName?: string;
  /** True when the CLI must page through every secret and filter them itself. */
  clientSide: boolean;
  matches(secret: SecretMetadata): boolean;
}

/** Glob with * for any run of characters and ? for one, the syntax secret permissions use. */
export function globMatcher(pattern: string): (value: string) => boolean {
  if (!/[*?]/.test(pattern)) return (value) => value === pattern;
  const source = pattern
    .split('')
    .map((c) =>
      c === '*' ? '.*'
      : c === '?' ? '.'
      : c.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&'),
    )
    .join('');
  const regex = new RegExp(`^${source}$`, 's');
  return (value) => regex.test(value);
}

/**
 * Build a filter over secret metadata. The server filters only by exact name, so a type,
 * wildcard name or metadata condition is applied here. Every condition must hold.
 */
export function parseSecretFilter(flags: SecretFilterFlags): SecretFilter {
  const conditions: ((secret: SecretMetadata) => boolean)[] = [];
  const exactName = flags.name !== undefined && !/[*?]/.test(flags.name);
  if (flags.name !== undefined && !exactName) {
    const match = globMatcher(flags.name);
    conditions.push((secret) => match(secret.name));
  }
  if (flags.type !== undefined) {
    const match = globMatcher(flags.type);
    conditions.push((secret) => match(secret.type));
  }
  for (const entry of flags.metadata ?? []) {
    const index = entry.indexOf('=');
    const key = index < 0 ? entry : entry.slice(0, index);
    if (!key) throw new Error('Use --metadata KEY=VALUE, or --metadata KEY to require the key.');
    if (index < 0) {
      conditions.push((secret) => Object.prototype.hasOwnProperty.call(secret.metadata ?? {}, key));
      continue;
    }
    const match = globMatcher(entry.slice(index + 1));
    conditions.push((secret) => metadataValues(secret.metadata?.[key]).some(match));
  }
  return {
    ...(exactName && { serverName: flags.name }),
    clientSide: conditions.length > 0,
    matches: (secret) => conditions.every((condition) => condition(secret)),
  };
}

/** A list matches when any element does; other values compare as text. */
function metadataValues(value: unknown): string[] {
  if (value === undefined || value === null) return [];
  if (Array.isArray(value)) return value.flatMap(metadataValues);
  return [typeof value === 'object' ? JSON.stringify(value) : String(value)];
}

/** One line per metadata key, lists joined by commas, for a table cell. */
export function formatSecretMetadata(metadata: Record<string, unknown> | undefined): string {
  return Object.entries(metadata ?? {})
    .map(([key, value]) => `${key}=${metadataValues(value).join(',')}`)
    .join('\n');
}
