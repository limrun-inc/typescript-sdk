import type Limrun from '@limrun/api';
import type { SecretMetadata } from '@limrun/api/resources/secrets';
import { renderTable } from './formatting';
import { APPLE_CERTIFICATE_TYPE, APPLE_PROVISIONING_PROFILE_TYPE } from './apple-signing-secrets';
import { globMatcher, formatSecretMetadata } from './secret-filter';
import {
  ANDROID_SIGNING_KEY_TYPE,
  APP_STORE_CONNECT_API_KEY_TYPE,
  GOOGLE_PLAY_OAUTH_TYPE,
  GOOGLE_PLAY_SERVICE_ACCOUNT_TYPE,
} from './limrun-signing-store';

/** A saved store credential, described from metadata only. */
export interface StoreSecret {
  name: string;
  type: string;
  /** What the credential is, in words. */
  kind: string;
  state: SecretMetadata['state'];
  createdAt: string;
  metadata: Record<string, unknown>;
  expirationDate?: string;
  expired?: boolean;
  /** How a build uses it. */
  usage: string;
}

/** A credential a store flow needs that is not saved yet, and the command that saves it. */
export interface MissingStoreSecret {
  need: string;
  reason: string;
  command: string;
}

export interface StoreSecretReport {
  secrets: StoreSecret[];
  missing: MissingStoreSecret[];
}

const kinds: Record<string, { kind: string; usage: (secret: SecretMetadata) => string }> = {
  [APP_STORE_CONNECT_API_KEY_TYPE]: {
    kind: 'App Store Connect API key',
    usage: (secret) =>
      `xcode build finds it for its team; or --asc-key-secret ${secret.name}` +
      (detail(secret, 'issuerId') ? '' : ' (individual key: uploads only, not cloud signing)'),
  },
  [APPLE_CERTIFICATE_TYPE]: {
    kind: 'Signing certificate',
    usage: (secret) => `--certificate-secret ${secret.name}`,
  },
  [APPLE_PROVISIONING_PROFILE_TYPE]: {
    kind: 'Provisioning profile',
    usage: (secret) => `--provisioning-profile-secret ${secret.name}`,
  },
  [GOOGLE_PLAY_OAUTH_TYPE]: {
    kind: 'Google Play sign-in',
    usage: (secret) =>
      secret.name === 'GOOGLE_PLAY_OAUTH' ?
        'gradle build --upload-to-playstore uses it by default'
      : `--playstore-secret ${secret.name}`,
  },
  [GOOGLE_PLAY_SERVICE_ACCOUNT_TYPE]: {
    kind: 'Google Play service account',
    usage: (secret) => `--playstore-secret ${secret.name}`,
  },
  [ANDROID_SIGNING_KEY_TYPE]: {
    kind: 'Android upload key',
    usage: (secret) =>
      secret.name.endsWith('/ANDROID_UPLOAD_KEY') ?
        `gradle build --sign uses it for ${secret.name.slice(0, -'/ANDROID_UPLOAD_KEY'.length)}`
      : 'not under the <application-id>/ANDROID_UPLOAD_KEY name gradle build --sign looks for',
  },
};

function detail(secret: SecretMetadata, key: string): string | undefined {
  const value = secret.metadata?.[key];
  return typeof value === 'string' && value ? value : undefined;
}

function list(secret: SecretMetadata, key: string): string[] {
  const value = secret.metadata?.[key];
  return (
    Array.isArray(value) ? value.map(String)
    : typeof value === 'string' ? value.split(',')
    : []
  );
}

/** Every visible secret of the given types, from metadata only. */
export async function listStoreSecrets(client: Limrun, types: string[]): Promise<SecretMetadata[]> {
  const wanted = new Set(types);
  const result: SecretMetadata[] = [];
  for (let offset = 0; ; offset += 100) {
    const { secrets } = await client.secrets.list({ limit: 100, offset });
    result.push(...secrets.filter((secret) => wanted.has(secret.type)));
    if (secrets.length < 100) return result;
  }
}

export function describeStoreSecret(secret: SecretMetadata, now = new Date()): StoreSecret {
  const expirationDate = detail(secret, 'expirationDate');
  const expires = expirationDate ? Date.parse(expirationDate) : NaN;
  const { kind, usage } = kinds[secret.type] ?? { kind: secret.type, usage: () => '' };
  return {
    name: secret.name,
    type: secret.type,
    kind,
    state: secret.state,
    createdAt: secret.createdAt,
    metadata: secret.metadata ?? {},
    ...(expirationDate && { expirationDate }),
    ...(!Number.isNaN(expires) && { expired: expires < now.getTime() }),
    usage: usage(secret),
  };
}

/** Apple team of a secret: its teamID metadata, or the <team>/ prefix of its name. */
export function secretTeam(secret: SecretMetadata): string | undefined {
  return detail(secret, 'teamID') ?? (secret.name.includes('/') ? secret.name.split('/')[0] : undefined);
}

/** Whether a profile covers a bundle ID, including wildcard profiles such as TEAM.com.example.*. */
export function profileCoversBundle(secret: SecretMetadata, bundleId: string): boolean {
  return list(secret, 'bundleIDs').some((pattern) => globMatcher(pattern.trim())(bundleId));
}

export async function appleStoreSecrets(
  client: Limrun,
  filters: { teamId?: string; bundleId?: string },
  now = new Date(),
): Promise<StoreSecretReport> {
  let secrets = await listStoreSecrets(client, [
    APP_STORE_CONNECT_API_KEY_TYPE,
    APPLE_CERTIFICATE_TYPE,
    APPLE_PROVISIONING_PROFILE_TYPE,
  ]);
  if (filters.teamId) secrets = secrets.filter((secret) => secretTeam(secret) === filters.teamId);
  if (filters.bundleId) {
    // Keys and certificates serve every app of their team; profiles serve specific bundles.
    secrets = secrets.filter(
      (secret) =>
        secret.type !== APPLE_PROVISIONING_PROFILE_TYPE || profileCoversBundle(secret, filters.bundleId!),
    );
  }
  const missing: MissingStoreSecret[] = [];
  const keys = secrets.filter((secret) => secret.type === APP_STORE_CONNECT_API_KEY_TYPE);
  if (!keys.length) {
    missing.push({
      need: 'App Store Connect API key',
      reason: 'xcode build --upload-to-appstore and cloud signing need it.',
      command: `lim ios apple create-api-key${
        filters.teamId ? ` --team-id ${filters.teamId}` : ''
      } --nickname "Lim CLI" --role ADMIN`,
    });
  } else if (!filters.teamId && new Set(keys.map(secretTeam)).size > 1) {
    missing.push({
      need: 'A team selection',
      reason: 'Keys for several teams are saved, so builds need --team-id or --asc-key-secret.',
      command: 'lim ios apple secrets --team-id <team>',
    });
  }
  return { secrets: secrets.map((secret) => describeStoreSecret(secret, now)), missing };
}

export async function playStoreSecrets(
  client: Limrun,
  filters: { applicationId?: string },
  now = new Date(),
): Promise<StoreSecretReport> {
  let secrets = await listStoreSecrets(client, [
    GOOGLE_PLAY_OAUTH_TYPE,
    GOOGLE_PLAY_SERVICE_ACCOUNT_TYPE,
    ANDROID_SIGNING_KEY_TYPE,
  ]);
  if (filters.applicationId) {
    // Play credentials serve every app; upload keys serve one.
    secrets = secrets.filter(
      (secret) =>
        secret.type !== ANDROID_SIGNING_KEY_TYPE ||
        secret.name === `${filters.applicationId}/ANDROID_UPLOAD_KEY`,
    );
  }
  const missing: MissingStoreSecret[] = [];
  if (!secrets.some((secret) => secret.type !== ANDROID_SIGNING_KEY_TYPE)) {
    missing.push({
      need: 'Google Play credential',
      reason: 'gradle build --upload-to-playstore needs a Google sign-in or service account.',
      command: 'lim android play auth',
    });
  }
  if (filters.applicationId && !secrets.some((secret) => secret.type === ANDROID_SIGNING_KEY_TYPE)) {
    missing.push({
      need: `Upload key for ${filters.applicationId}`,
      reason:
        'gradle build --sign creates it on first use; create it now to enroll it in Play App Signing first.',
      command: `lim android play generate-keystore --application-id ${filters.applicationId}`,
    });
  }
  return { secrets: secrets.map((secret) => describeStoreSecret(secret, now)), missing };
}

/** A table of saved credentials followed by what is missing. */
export function renderStoreSecretReport(report: StoreSecretReport): string {
  const sections = [];
  sections.push(
    report.secrets.length ?
      renderTable(
        ['Name', 'Kind', 'Details', 'Expires', 'Use'],
        report.secrets.map((secret) => {
          const { expirationDate: _, ...details } = secret.metadata;
          return [
            secret.name + (secret.state === 'ready' ? '' : ` (${secret.state})`),
            secret.kind,
            formatSecretMetadata(details),
            secret.expirationDate ?
              secret.expirationDate.slice(0, 10) + (secret.expired ? ' (expired)' : '')
            : '',
            secret.usage,
          ];
        }),
      )
    : 'No credentials are saved.',
  );
  for (const item of report.missing) {
    sections.push(`Missing: ${item.need}. ${item.reason}\n  Run: ${item.command}`);
  }
  return sections.join('\n\n');
}
