import type Limrun from '@limrun/api';
import type { SecretMetadata } from '@limrun/api/resources/secrets';
import { LimrunSigningSecretStore } from './limrun-signing-store';

export const APPLE_CERTIFICATE_TYPE = 'appleCertificate';
export const APPLE_PROVISIONING_PROFILE_TYPE = 'appleProvisioningProfile';

export interface ResolvedSigningSecrets {
  certificateSecret?: string;
  provisioningProfileSecrets?: string[];
  /** `secret:<target>:read` for each, which the instance role needs. */
  permissions: string[];
}

/**
 * Check explicitly named manual-signing secrets from their metadata only, so a typo or a
 * profile for another certificate fails before a billed instance exists. Nothing here picks
 * a certificate or profile on its own; builds without these flags use cloud signing.
 */
export async function resolveSigningSecrets(
  flags: { 'certificate-secret'?: string; 'provisioning-profile-secret'?: string[] },
  client: Limrun,
  store = new LimrunSigningSecretStore(client),
): Promise<ResolvedSigningSecrets> {
  const result: ResolvedSigningSecrets = { permissions: [] };
  const lookup = async (name: string, type: string, what: string) => {
    const secret = await store.ready(name);
    if (!secret) throw new Error(`No secret named ${name} was found.`);
    if (secret.type !== type) throw new Error(`The secret ${name} holds a ${secret.type}, not ${what}.`);
    const target = `name/${name}`;
    result.permissions.push(`secret:${target}:read`);
    return { secret, target };
  };
  let certificate: SecretMetadata | undefined;
  if (flags['certificate-secret'] !== undefined) {
    const found = await lookup(flags['certificate-secret'], APPLE_CERTIFICATE_TYPE, 'a signing certificate');
    certificate = found.secret;
    result.certificateSecret = found.target;
  }
  for (const name of flags['provisioning-profile-secret'] ?? []) {
    const { secret, target } = await lookup(name, APPLE_PROVISIONING_PROFILE_TYPE, 'a provisioning profile');
    if (certificate) checkProfileMatchesCertificate(secret, certificate);
    (result.provisioningProfileSecrets ??= []).push(target);
  }
  return result;
}

/** Profiles name the certificates they allow by serial number; compare when both sides say. */
function checkProfileMatchesCertificate(profile: SecretMetadata, certificate: SecretMetadata): void {
  const details = (secret: SecretMetadata) => secret.metadata ?? {};
  const serial = details(certificate)['serialNumber'];
  // Clients store the list as an array or as the value's comma-separated string.
  const value = details(profile)['certificateSerialNumbers'];
  const allowed =
    Array.isArray(value) ? value
    : typeof value === 'string' ?
      value
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean)
    : [];
  if (typeof serial === 'string' && allowed.length) {
    const normalize = (value: unknown) => String(value).toUpperCase().replace(/^0+/, '');
    if (!allowed.some((value) => normalize(value) === normalize(serial))) {
      throw new Error(
        `The profile ${profile.name} does not allow the certificate ${certificate.name}. Regenerate the profile for that certificate or pick another one.`,
      );
    }
  }
  const team = details(certificate)['teamID'];
  const profileTeam = details(profile)['teamID'];
  if (typeof team === 'string' && typeof profileTeam === 'string' && team !== profileTeam) {
    throw new Error(
      `The profile ${profile.name} belongs to team ${profileTeam}, but the certificate ${certificate.name} belongs to team ${team}.`,
    );
  }
}
