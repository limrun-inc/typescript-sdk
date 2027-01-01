import Limrun, { APIError } from '@limrun/api';
import { whoAmI } from '../backend';
import { isLoginRequiredError } from '../auth';
import { fail, loginHelp } from '../permissions';

export type Provider = {
  name: string;
  issuer: string;
  jwksUrl: string;
  audience: string;
  condition: string;
  enabled: boolean;
};
export type Binding = {
  name: string;
  providerId: string;
  condition: string;
  permissions: string[];
  maxSessionDurationSeconds: number;
  enabled: boolean;
};
export type Saved<T> = T & { id: string; createdAt: string };

function segment(id: string) {
  if (!/^[A-Za-z0-9_-]+$/.test(id))
    fail('INVALID_ID', 'Expected a resource ID.', [
      'Use lim workload-identity provider list or lim workload-identity binding list.',
    ]);
  return id;
}

function collection<T>(client: Limrun, path: string) {
  return {
    async list() {
      return (await client.get<{ items: Saved<T>[] }>(path)).items;
    },
    async get(id: string) {
      return client.get<Saved<T>>(path + '/' + segment(id));
    },
    async save(body: T, id?: string) {
      // A lost POST response is ambiguous. Re-running setup lists existing grants before retrying.
      return id === undefined ?
          client.post<Saved<T>>(path, { body, maxRetries: 0 })
        : client.put<Saved<T>>(path + '/' + segment(id), { body, maxRetries: 0 });
    },
    async remove(id: string) {
      await client.delete(path + '/' + segment(id));
      return { id, ok: true };
    },
  };
}
export function management(client: Limrun, organizationId: string) {
  const base = `/v1/organizations/${segment(organizationId)}/federation_`;
  return {
    organizationId,
    providers: collection<Provider>(client, base + 'providers'),
    bindings: collection<Binding>(client, base + 'bindings'),
  };
}
export type Management = ReturnType<typeof management>;

// A management command never opens the browser or replays a write after reauthentication.
export async function manage<T>(client: Limrun, execute: (api: Management) => Promise<T>) {
  try {
    return await execute(management(client, await whoAmI(client)));
  } catch (failure) {
    const cause = (failure as { cause?: unknown })?.cause;
    const err = cause instanceof APIError ? cause : failure;
    if (isLoginRequiredError(err) || (err instanceof APIError && err.status === 403)) {
      fail(
        'FEDERATION_ACCESS_DENIED',
        err instanceof APIError && err.status === 403 ?
          err.message
        : 'Workload identity management requires an approved login.',
        [loginHelp, 'Run lim whoami to check the active organization and permissions.'],
        { status: err instanceof APIError ? err.status : undefined },
      );
    }
    if (err instanceof APIError) {
      fail(
        'FEDERATION_API_ERROR',
        err.message,
        [
          err.status === 409 ?
            'List bindings with lim workload-identity binding list and check their provider IDs.'
          : 'Check lim workload-identity --help and lim permissions list.',
        ],
        { status: err.status },
      );
    }
    throw err;
  }
}

export function checkConfig(config: Provider | Binding) {
  if (!config.name.trim() || Buffer.byteLength(config.name) > 128)
    fail('INVALID_NAME', 'Name must contain 1 to 128 bytes.', ['Pass --name with a shorter, nonempty name.']);
  if (!config.condition.trim() || Buffer.byteLength(config.condition) > 4096)
    fail('INVALID_CONDITION', 'A CEL condition must contain 1 to 4096 bytes.', [
      'Check the assertion claims in the condition.',
    ]);
  if ('providerId' in config) {
    segment(config.providerId);
    return;
  }
  for (const address of [config.issuer, config.jwksUrl]) {
    const url = URL.canParse(address) ? new URL(address) : undefined;
    if (
      !url ||
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      url.hash ||
      Buffer.byteLength(address) > 2048
    )
      fail('INVALID_ISSUER', 'Issuer and JWKS URL must use HTTPS without credentials or fragments.', [
        'Check --issuer and --jwks-url against the issuer’s OIDC discovery document.',
      ]);
  }
  if (!config.audience.trim() || Buffer.byteLength(config.audience) > 512)
    fail('INVALID_AUDIENCE', 'Audience must contain 1 to 512 bytes.', [
      'Use --audience limrun for the default.',
    ]);
}
