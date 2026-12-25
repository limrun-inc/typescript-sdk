import { secretTarget } from './secret-input';

/**
 * Maps repeatable curl-style 'Name: value' entries, from --tunnel-header or
 * the flag named by `flag`, onto a create spec's header map. It checks only the
 * shape and duplicate names; the API enforces the rest, such as limits and
 * reserved names.
 *
 * Duplicate names are rejected case-insensitively, because header names are
 * case-insensitive on the wire and one would silently replace the other.
 */
export function parseTunnelHeaders(
  values: string[] | undefined,
  flag = '--tunnel-header',
): Record<string, string> | undefined {
  if (!values?.length) return undefined;
  const headers: Array<[string, string]> = [];
  const seen = new Set<string>();
  for (const [index, entry] of values.entries()) {
    const separator = entry.indexOf(':');
    const name = separator > 0 ? entry.slice(0, separator).trim() : '';
    if (!name) {
      // Reported by position, never echoed: the entry may carry a sensitive value.
      throw new Error(`${flag} #${index + 1} must look like 'Name: value'.`);
    }
    const key = name.toLowerCase();
    if (seen.has(key)) {
      throw new Error(`Duplicate ${flag} name ${JSON.stringify(name)}.`);
    }
    seen.add(key);
    headers.push([name, entry.slice(separator + 1).trim()]);
  }
  // fromEntries keeps a name such as __proto__ an own key, for the API to judge.
  return Object.fromEntries(headers);
}

/**
 * Maps repeatable 'Name=secret' entries, such as --tunnel-header-from-secret
 * 'Authorization=name/proxy-key', onto a create spec's header-to-secret map. A
 * secret is a TID or an exact name, with or without its `name/` prefix. Duplicate
 * names are rejected case-insensitively, as in parseTunnelHeaders.
 */
export function parseHeaderSecrets(
  values: string[] | undefined,
  flag: string,
): Record<string, string> | undefined {
  if (!values?.length) return undefined;
  const headers: Array<[string, string]> = [];
  const seen = new Set<string>();
  for (const [index, entry] of values.entries()) {
    const separator = entry.indexOf('=');
    const name = separator > 0 ? entry.slice(0, separator).trim() : '';
    let target: string | undefined;
    try {
      target = name ? secretTarget(entry.slice(separator + 1).trim()) : undefined;
    } catch {
      target = undefined;
    }
    if (!target) {
      throw new Error(
        `${flag} #${index + 1} must look like 'Name=name/<secret>', with an exact secret name.`,
      );
    }
    const key = name.toLowerCase();
    if (seen.has(key)) {
      throw new Error(`Duplicate ${flag} name ${JSON.stringify(name)}.`);
    }
    seen.add(key);
    headers.push([name, target]);
  }
  return Object.fromEntries(headers);
}

/**
 * Rejects a header name given both as a value and as a secret, regardless of
 * case: the API refuses it, and for egress headers only after the instance runs.
 */
export function assertDistinctHeaderNames(
  values: Record<string, string> | undefined,
  valuesFlag: string,
  secrets: Record<string, string> | undefined,
  secretsFlag: string,
): void {
  const names = new Set(Object.keys(values ?? {}).map((name) => name.toLowerCase()));
  for (const name of Object.keys(secrets ?? {})) {
    if (names.has(name.toLowerCase())) {
      throw new Error(`Header ${JSON.stringify(name)} is in both ${valuesFlag} and ${secretsFlag}.`);
    }
  }
}
