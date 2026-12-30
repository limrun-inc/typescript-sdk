import type { AppleCredentials } from './apple-auth-credentials';

export interface XcodeSigningFlagValues {
  'certificate-p12'?: string;
  'certificate-password'?: string;
  'provisioning-profile'?: string[];
  'certificate-secret'?: string;
  'provisioning-profile-secret'?: string[];
}

export interface XcodeCloudSigningFlagValues extends XcodeSigningFlagValues {
  'signing-method'?: string;
  'team-id'?: string;
  'asc-key-id'?: string;
  'asc-issuer-id'?: string;
  'asc-key'?: string;
  entitlements?: string[];
}

export interface EntitlementsEntry {
  /** Empty string targets the top-level app; the server resolves its bundle id. */
  bundleId: string;
  path: string;
}

// A value is <bundleId>=<path> when the left side of its first '=' looks
// like a reverse-DNS bundle id: bundle-id charset and at least one dot.
// Anything else, including paths containing '=', is a bare path; ./-prefix a
// path to force that reading.
const bundleIDPrefixPattern = /^[A-Za-z0-9][A-Za-z0-9.-]*$/;

export function parseEntitlementsEntries(values: string[]): {
  entries?: EntitlementsEntry[];
  problem?: string;
} {
  const entries: EntitlementsEntry[] = [];
  const seen = new Set<string>();
  for (const value of values) {
    let bundleId = '';
    let path = value;
    const eq = value.indexOf('=');
    if (eq > 0) {
      const prefix = value.slice(0, eq);
      if (bundleIDPrefixPattern.test(prefix) && prefix.includes('.')) {
        bundleId = prefix;
        path = value.slice(eq + 1);
      }
    }
    if (path === '') {
      return { problem: `--entitlements ${value} is missing the plist path.` };
    }
    if (seen.has(bundleId)) {
      return {
        problem:
          bundleId === '' ?
            '--entitlements takes at most one bare path (the app); use <bundleId>=<path> for embedded bundles.'
          : `--entitlements provided twice for bundle id ${bundleId}.`,
      };
    }
    seen.add(bundleId);
    entries.push({ bundleId, path });
  }
  return { entries };
}

export function hasSigningFlags(flags: XcodeSigningFlagValues): boolean {
  return (
    flags['certificate-p12'] !== undefined ||
    flags['certificate-password'] !== undefined ||
    flags['provisioning-profile'] !== undefined ||
    flags['certificate-secret'] !== undefined ||
    flags['provisioning-profile-secret'] !== undefined
  );
}

/**
 * Returns the problem with an incomplete signing flag group, or undefined
 * when the group is absent or complete. Pure and oclif-free so the command
 * can reject a doomed combination before resolving (and possibly
 * auto-creating) a billed instance.
 */
export function signingFlagsProblem(flags: XcodeSigningFlagValues): string | undefined {
  if (!hasSigningFlags(flags)) {
    return undefined;
  }
  const fromSecret = flags['certificate-secret'] !== undefined;
  const fromFile = flags['certificate-p12'] !== undefined || flags['certificate-password'] !== undefined;
  if (fromSecret && fromFile) {
    return 'Use either --certificate-secret or --certificate-p12 with --certificate-password, not both.';
  }
  const certificate =
    fromSecret || (flags['certificate-p12'] !== undefined && flags['certificate-password'] !== undefined);
  const profiles =
    flags['provisioning-profile'] !== undefined || flags['provisioning-profile-secret'] !== undefined;
  if (!certificate || !profiles) {
    return 'Signed device builds require --certificate-p12 with --certificate-password, or --certificate-secret, plus --provisioning-profile or --provisioning-profile-secret.';
  }
  const secrets = flags['provisioning-profile-secret'] ?? [];
  if (new Set(secrets).size !== secrets.length) {
    return '--provisioning-profile-secret names the same profile twice.';
  }
  return undefined;
}

export function hasCloudSigningFlags(flags: XcodeCloudSigningFlagValues): boolean {
  return flags['signing-method'] !== undefined || flags['team-id'] !== undefined;
}

export function cloudSigningFlagsProblem(
  flags: XcodeCloudSigningFlagValues,
  saved?: AppleCredentials,
): string | undefined {
  if (flags.entitlements !== undefined && flags['signing-method'] === undefined) {
    return '--entitlements requires --signing-method.';
  }
  if (!hasCloudSigningFlags(flags)) {
    return undefined;
  }
  if (flags['signing-method'] === undefined) {
    return '--team-id requires --signing-method.';
  }
  const parsed = parseEntitlementsEntries(flags.entitlements ?? []);
  if (parsed.problem) {
    return parsed.problem;
  }
  if (hasSigningFlags(flags)) {
    return 'Cloud signing flags cannot be combined with the manual signing flags (--certificate-p12, --certificate-password, --provisioning-profile, --certificate-secret, --provisioning-profile-secret).';
  }
  const missing: string[] = [];
  if (!flags['team-id'] && !saved?.teamID) missing.push('--team-id');
  if (saved?.kind === 'secret') {
    if (!saved.hasIssuer) {
      return `Cloud signing needs a team API key, but ${saved.target.slice(
        5,
      )} has no issuer ID. Create a team key with lim ios apple create-api-key --role ADMIN and pass the secret it returns with --asc-key-secret.`;
    }
  } else {
    if (!flags['asc-key-id'] && !saved?.keyId) missing.push('--asc-key-id');
    if (!flags['asc-issuer-id'] && !saved?.issuerId) missing.push('--asc-issuer-id');
    if (!flags['asc-key'] && !saved?.privateKeyP8Base64) missing.push('--asc-key');
  }
  if (missing.length > 0) {
    return `--signing-method requires ${missing.join(', ')}.`;
  }
  return undefined;
}
