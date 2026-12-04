import type Limrun from '@limrun/api';
import { APIError } from '@limrun/api';
import type { SecretMetadata } from '@limrun/api/resources/secrets';

export type SigningSecretData = Record<string, string>;
export interface SigningSecret {
  type: string;
  name: string;
  data: SigningSecretData;
}

export const APP_STORE_CONNECT_API_KEY_TYPE = 'appStoreConnectApiKey';
export const ANDROID_SIGNING_KEY_TYPE = 'androidSigningKey';
export const GOOGLE_PLAY_SERVICE_ACCOUNT_TYPE = 'googlePlayServiceAccount';
export const GOOGLE_PLAY_OAUTH_TYPE = 'googlePlayOAuth';

/** One upload key per app, beside the Apple `<team>/APP_STORE_CONNECT_API_KEY` convention. */
export function androidUploadKeySecretName(applicationId: string): string {
  return `${applicationId}/ANDROID_UPLOAD_KEY`;
}

/** The Google sign-in `lim android play auth` saves unless told otherwise. */
export const GOOGLE_PLAY_OAUTH_SECRET_NAME = 'GOOGLE_PLAY_OAUTH';

// Mirrors the Console's connection metadata, so either client shows the same details.
// Only these descriptive fields leave the direct-to-Google value path.
const metadataFields: Record<string, string[]> = {
  appStoreConnectApiKey: [
    'keyId',
    'issuerId',
    'vendorNumber',
    'roles',
    'nickname',
    'teamID',
    'expirationDate',
  ],
  appleCertificate: ['certificateType', 'teamID', 'certificateID', 'serialNumber', 'expirationDate'],
  appleProvisioningProfile: [
    'bundleIDs',
    'certificateSerialNumbers',
    'teamID',
    'profileName',
    'uuid',
    'expirationDate',
  ],
  androidSigningKey: ['keyAlias', 'sha1', 'sha256'],
  googlePlayOAuth: ['clientId'],
};
const listFields = new Set(['bundleIDs', 'certificateSerialNumbers', 'roles']);

export function signingSecretMetadata(type: string, data: SigningSecretData): Record<string, unknown> {
  if (type === GOOGLE_PLAY_SERVICE_ACCOUNT_TYPE) {
    try {
      const account = JSON.parse(Buffer.from(data['serviceAccountJsonBase64'] ?? '', 'base64').toString());
      return Object.fromEntries(
        ['project_id', 'client_email', 'client_id', 'private_key_id']
          .filter((key) => typeof account[key] === 'string')
          .map((key) => [key, account[key]]),
      );
    } catch {
      return {};
    }
  }
  return Object.fromEntries(
    (metadataFields[type] ?? [])
      .filter((key) => data[key])
      .map((key) => [
        key,
        listFields.has(key) ?
          data[key]!.split(',')
            .map((item) => item.trim())
            .filter(Boolean)
        : data[key],
      ]),
  );
}

export interface LimrunSigningSecretStoreOptions {
  /** How long to wait for new secret storage to become ready. */
  readyTimeoutMs?: number;
  /** How long to wait for another client to finish writing a value it just created. */
  valueTimeoutMs?: number;
  sleep?: (ms: number) => Promise<void>;
  /** Transport for direct Google requests; tests replace it. */
  storageFetch?: typeof fetch;
}

/**
 * Store credentials in the organization's Limrun secret storage. Only descriptive metadata
 * goes to Limrun; values travel directly to and from Google with a one-secret grant.
 * Implements the SigningSecretStore interface of @limrun/apple-auth and @limrun/play-auth.
 */
export class LimrunSigningSecretStore {
  private readonly readyTimeoutMs: number;
  private readonly valueTimeoutMs: number;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly storageFetch: typeof fetch | undefined;

  constructor(
    private readonly client: Limrun,
    options: LimrunSigningSecretStoreOptions = {},
  ) {
    this.readyTimeoutMs = options.readyTimeoutMs ?? 30_000;
    this.valueTimeoutMs = options.valueTimeoutMs ?? 20_000;
    this.sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    this.storageFetch = options.storageFetch;
  }

  /** Secret metadata by exact name, without reading its value. */
  async find(name: string): Promise<SecretMetadata | undefined> {
    const { secrets } = await this.client.secrets.list({ nameFilter: name, limit: 1 });
    return secrets.find((secret) => secret.name === name);
  }

  /**
   * Metadata of a secret that is ready to read, waiting while new storage is provisioned.
   * Builds only get grants for ready secrets, so a reference to a pending one would fail later.
   */
  async ready(name: string): Promise<SecretMetadata | undefined> {
    const deadline = Date.now() + this.readyTimeoutMs;
    for (let metadata = await this.find(name); ; metadata = await this.find(name)) {
      if (!metadata || metadata.state === 'ready') return metadata;
      if (metadata.state === 'deleting') throw new Error(`The secret ${name} is being deleted.`);
      if (Date.now() >= deadline) {
        throw new Error(`Secret storage for ${name} is still being prepared. Retry shortly.`);
      }
      await this.sleep(1000);
    }
  }

  /** Metadata of every secret of one type, without values. */
  async listType(type: string): Promise<SecretMetadata[]> {
    const result: SecretMetadata[] = [];
    for (let offset = 0; ; offset += 100) {
      const { secrets } = await this.client.secrets.list({ limit: 100, offset });
      result.push(...secrets.filter((secret) => secret.type === type));
      if (secrets.length < 100) return result;
    }
  }

  async list(): Promise<{ type: string; name: string; createdAt?: string }[]> {
    const result = [];
    for (let offset = 0; ; offset += 100) {
      const { secrets } = await this.client.secrets.list({ limit: 100, offset });
      result.push(...secrets.map(({ type, name, createdAt }) => ({ type, name, createdAt })));
      if (secrets.length < 100) return result;
    }
  }

  async get(type: string, name: string): Promise<SigningSecret | undefined> {
    const metadata = await this.find(name);
    if (!metadata) return undefined;
    checkType(metadata, type);
    const data = await this.readValue(metadata);
    return data && { type, name, data };
  }

  /** Save under a stable name, replacing the value of an existing secret of the same type. */
  async put(type: string, name: string, data: SigningSecretData): Promise<SigningSecret> {
    const { metadata, created } = await this.container(type, name, data);
    await this.client.secrets.write(metadata.id, JSON.stringify(data), this.valueOptions());
    if (!created) await this.updateMetadata(metadata, signingSecretMetadata(type, data));
    return { type, name, data };
  }

  /**
   * Save only when no value exists yet. Returns the stored secret, which is another client's
   * when it got there first, so concurrent first builds sign with one upload key.
   *
   * ownField names a metadata field unique to this value, such as an Apple key ID. An empty
   * secret whose field matches was made by an interrupted attempt of this same save, for
   * example one a login retry repeats, so the value is written into it.
   */
  async create(
    type: string,
    name: string,
    data: SigningSecretData,
    options: { ownField?: string } = {},
  ): Promise<{ secret: SigningSecret; created: boolean }> {
    const { metadata, created } = await this.container(type, name, data);
    const own =
      !!options.ownField &&
      !!data[options.ownField] &&
      metadata.metadata?.[options.ownField] === data[options.ownField];
    if (created) {
      await this.client.secrets.write(metadata.id, JSON.stringify(data), this.valueOptions());
      return { secret: { type, name, data }, created: true };
    }
    // The creator writes right after the container is ready, so wait for that value. Never
    // write over it: a slow creator's key may already be registered with a store.
    const deadline = Date.now() + this.valueTimeoutMs;
    for (;;) {
      const existing = await this.readValue(metadata);
      if (existing) return { secret: { type, name, data: existing }, created: false };
      if (own) {
        await this.client.secrets.write(metadata.id, JSON.stringify(data), this.valueOptions());
        return { secret: { type, name, data }, created: true };
      }
      if (Date.now() >= deadline) {
        throw new Error(
          `The secret ${name} exists but has no value. If no other build is saving it, delete it with lim secret delete ${name} and retry.`,
        );
      }
      await this.sleep(1000);
    }
  }

  async delete(type: string, name: string): Promise<void> {
    const metadata = await this.find(name);
    if (!metadata) return;
    checkType(metadata, type);
    await this.client.secrets.delete(metadata.id);
  }

  private valueOptions() {
    return this.storageFetch ? { storageFetch: this.storageFetch } : undefined;
  }

  private async readValue(metadata: SecretMetadata): Promise<SigningSecretData | undefined> {
    let bytes: Uint8Array;
    try {
      bytes = await this.client.secrets.read(metadata.id, this.valueOptions());
    } catch (error) {
      // A container without a version yet has no value.
      if (error instanceof Error && error.message.includes('(HTTP 404)')) return undefined;
      throw error;
    }
    let data: unknown;
    try {
      data = JSON.parse(Buffer.from(bytes).toString('utf8'));
    } catch {
      // JSON parser messages can quote credential bytes.
      throw new Error(`The stored credential ${metadata.name} is not valid JSON.`);
    } finally {
      bytes.fill(0);
    }
    if (
      !data ||
      typeof data !== 'object' ||
      Array.isArray(data) ||
      Object.values(data).some((value) => typeof value !== 'string')
    ) {
      throw new Error(`The stored credential ${metadata.name} has an invalid format.`);
    }
    return data as SigningSecretData;
  }

  private async container(
    type: string,
    name: string,
    data: SigningSecretData,
  ): Promise<{ metadata: SecretMetadata; created: boolean }> {
    let metadata: SecretMetadata | undefined;
    let created = false;
    try {
      metadata = await this.client.secrets.create({
        name,
        type,
        metadata: signingSecretMetadata(type, data),
      });
      created = true;
    } catch (error) {
      // 409: the name exists. 503: storage is still provisioning the new container.
      if (!(error instanceof APIError) || (error.status !== 409 && error.status !== 503)) throw error;
      created = error.status === 503;
    }
    const deadline = Date.now() + this.readyTimeoutMs;
    for (;;) {
      if (metadata?.state === 'ready') break;
      if (metadata?.state === 'deleting')
        throw new Error(`The secret ${name} is being deleted. Retry later.`);
      if (Date.now() >= deadline) {
        throw new Error(`Secret storage for ${name} is still being prepared. Retry shortly.`);
      }
      if (metadata) await this.sleep(1000);
      metadata = await this.find(name);
      if (!metadata && !created) throw new Error(`The secret ${name} disappeared. Retry.`);
    }
    checkType(metadata, type);
    return { metadata, created };
  }

  private async updateMetadata(metadata: SecretMetadata, details: Record<string, unknown>) {
    const current = metadata.metadata ?? {};
    const same =
      Object.keys(current).length === Object.keys(details).length &&
      Object.entries(details).every(([key, value]) => JSON.stringify(current[key]) === JSON.stringify(value));
    if (same) return;
    try {
      await this.client.secrets.update(metadata.id, { metadata: details });
    } catch (error) {
      throw new Error(
        `The credential ${metadata.name} was saved, but its description was not updated: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }
}

function checkType(metadata: SecretMetadata, type: string): void {
  if (metadata.type !== type) {
    throw new Error(
      `The secret ${metadata.name} holds a ${metadata.type}, not a ${type}. Rename or delete it first.`,
    );
  }
}

type StoreMethods = Pick<LimrunSigningSecretStore, 'get' | 'put' | 'create' | 'list' | 'delete'>;

/**
 * Run each secret call through the command's login retry. Store writes happen after an Apple or
 * Google sign-in, and losing them to an expired Limrun session would discard the new credential.
 * The store is built per call because a login retry replaces the command's client.
 */
export function withAuthRetries(
  store: () => StoreMethods,
  withAuth: <T>(fn: () => Promise<T>) => Promise<T>,
): StoreMethods {
  return {
    get: (type, name) => withAuth(() => store().get(type, name)),
    put: (type, name, data) => withAuth(() => store().put(type, name, data)),
    create: (type, name, data, options) => withAuth(() => store().create(type, name, data, options)),
    list: () => withAuth(() => store().list()),
    delete: (type, name) => withAuth(() => store().delete(type, name)),
  };
}
