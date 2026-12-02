import type Limrun from '@limrun/api';
import { APIError } from '@limrun/api';
import type { SecretMetadata } from '@limrun/api/resources/secrets';

/**
 * An in-memory stand-in for `client.secrets`, for tests. It keeps Limrun's rules that matter
 * to callers: exact-name filters, 409 on duplicate names and 404 for a container without a value.
 */
export function fakeSecretsClient(options: { initialState?: SecretMetadata['state'] } = {}) {
  const secrets = new Map<string, SecretMetadata>();
  const values = new Map<string, string>();
  let next = 0;
  const byTarget = (target: string) => {
    const secret =
      target.startsWith('name/') ?
        [...secrets.values()].find((s) => s.name === target.slice(5))
      : secrets.get(target);
    if (!secret) throw new Error('Secret not found.');
    return secret;
  };
  const api = {
    list: jest.fn(async (query: { nameFilter?: string; limit?: number; offset?: number } = {}) => {
      const all = [...secrets.values()].filter((s) => !query.nameFilter || s.name === query.nameFilter);
      const offset = query.offset ?? 0;
      return { secrets: all.slice(offset, offset + (query.limit ?? 50)) };
    }),
    create: jest.fn(async (body: { name: string; type: string; metadata?: Record<string, unknown> }) => {
      if ([...secrets.values()].some((s) => s.name === body.name)) {
        throw APIError.generate(
          409,
          { message: 'A secret with this name already exists.' },
          undefined,
          new Headers(),
        );
      }
      const id = `secret_${String(next++).padStart(26, '0')}`;
      const secret: SecretMetadata = {
        id,
        name: body.name,
        type: body.type,
        organizationId: 'org_test',
        metadata: body.metadata ?? {},
        storageLocation: 'us',
        state: options.initialState ?? 'ready',
        createdAt: new Date(0).toISOString(),
      };
      secrets.set(id, secret);
      return { ...secret };
    }),
    update: jest.fn(async (target: string, body: { metadata: Record<string, unknown> }) => {
      const secret = byTarget(target);
      secret.metadata = body.metadata;
      return { ...secret };
    }),
    delete: jest.fn(async (target: string) => {
      const secret = byTarget(target);
      secrets.delete(secret.id);
      values.delete(secret.id);
    }),
    read: jest.fn(async (target: string) => {
      const value = values.get(byTarget(target).id);
      if (value === undefined) throw new Error('Secret storage request failed (HTTP 404).');
      return new TextEncoder().encode(value);
    }),
    write: jest.fn(async (target: string, value: string | Uint8Array) => {
      values.set(byTarget(target).id, typeof value === 'string' ? value : new TextDecoder().decode(value));
    }),
  };
  return {
    client: { secrets: api } as unknown as Limrun,
    api,
    secrets,
    /** The stored value of a secret by name, parsed. */
    value(name: string): Record<string, string> | undefined {
      const secret = [...secrets.values()].find((s) => s.name === name);
      const value = secret && values.get(secret.id);
      return value === undefined ? undefined : JSON.parse(value);
    },
    markReady() {
      for (const secret of secrets.values()) secret.state = 'ready';
    },
  };
}
