import * as apple from '@limrun/apple-auth';
import { appleAction } from '../../../lib/store-action-command';
import { Flags } from '@oclif/core';
import { savePrivateFile, downloadBytes } from '../../../lib/store-output';

// lim ios apple actions for developer service keys and App Store Connect API keys.

const listDeveloperKeys = appleAction({
  summary: 'List developer keys',
  flags: {},
  run: async (context) =>
    apple.listAppleDeveloperKeys({ relay: context.relay, teamId: context.team!.teamId }),
});

const createDeveloperKey = appleAction({
  summary: 'Create developer key',
  flags: {
    name: Flags.string({ description: 'Resource display name.', required: true }),
    apns: Flags.boolean({ description: 'Enable team-scoped APNs for development and production.' }),
    'device-check': Flags.boolean({ description: 'Enable DeviceCheck.' }),
    'music-id': Flags.string({ description: 'Opaque Apple Music ID.' }),
  },
  run: async (context, flags) =>
    apple.createAppleDeveloperKey({
      relay: context.relay,
      teamId: context.team!.teamId,
      name: flags['name'],
      apns: flags['apns'],
      deviceCheck: flags['device-check'],
      musicId: flags['music-id'],
    }),
});

const getDeveloperKey = appleAction({
  summary: 'Get developer key',
  flags: {
    id: Flags.string({ description: 'Opaque Apple record ID.', required: true }),
  },
  run: async (context, flags) =>
    apple.getAppleDeveloperKey({ relay: context.relay, teamId: context.team!.teamId, keyId: flags['id'] }),
});

const downloadDeveloperKey = appleAction({
  summary: 'Download developer key',
  flags: {
    id: Flags.string({ description: 'Opaque Apple record ID.', required: true }),
    output: Flags.string({
      description: 'Destination file. Must not exist; written with mode 0600.',
      required: true,
    }),
  },
  run: async (context, flags) =>
    savePrivateFile(
      flags.output,
      async () =>
        downloadBytes(
          await apple.downloadAppleDeveloperKey({
            relay: context.relay,
            teamId: context.team!.teamId,
            keyId: flags['id'],
          }),
        ),
      { oneTimeDownload: true },
    ),
});

const revokeDeveloperKey = appleAction({
  summary: 'Revoke developer key',
  flags: {
    id: Flags.string({ description: 'Opaque Apple record ID.', required: true }),
  },
  run: async (context, flags) =>
    apple.revokeAppleDeveloperKey({ relay: context.relay, teamId: context.team!.teamId, keyId: flags['id'] }),
});

const listApiKeys = appleAction({
  summary: 'List API keys',
  appStoreConnect: true,
  flags: {},
  run: async (context) => apple.listAppStoreConnectApiKeys({ relay: context.relay }),
});

const createApiKey = appleAction({
  summary: "Create an App Store Connect API key and save it in your organization's Limrun secrets",
  description:
    'Creates the key and saves its private half, which Apple serves only once, with the team issuer ID and vendor number, as a Limrun secret. Returns the secret name; pass it to xcode build with --asc-key-secret, or let builds for the team find <team>/APP_STORE_CONNECT_API_KEY, the default name. Refuses a secret name that is already taken, before creating anything. The private key is never written to this computer. Cloud signing needs an ADMIN key.',
  appStoreConnect: true,
  flags: {
    'all-apps-visible': Flags.boolean({
      description: 'Allow the key to see every app.',
      allowNo: true,
      default: true,
    }),
    nickname: Flags.string({ description: 'API key display name.', required: true }),
    role: Flags.string({
      description: 'Role for the API key. Repeat for several roles. Defaults to APP_MANAGER.',
      options: ['ADMIN', 'APP_MANAGER', 'CUSTOMER_SUPPORT', 'DEVELOPER', 'FINANCE', 'MARKETING', 'SALES'],
      multiple: true,
    }),
    'secret-name': Flags.string({
      description: 'Limrun secret to save the key as. Defaults to <team>/APP_STORE_CONNECT_API_KEY.',
    }),
  },
  run: async (context, flags) => {
    const teamId = context.team!.teamId;
    const secret = flags['secret-name'] ?? apple.appStoreConnectApiKeySecretName(teamId);
    if ((await context.store.list()).some((item) => item.name === secret)) {
      throw new Error(
        `The secret ${secret} already exists. Pass --secret-name, or delete it with lim secret delete ${secret}.`,
      );
    }
    const roles = (flags.role ?? ['APP_MANAGER']) as apple.AppStoreConnectApiKeyRole[];
    // Listing first primes the session's CSRF context, which Apple requires on the creation POST.
    await apple.listAppStoreConnectApiKeys({ relay: context.relay });
    const keyId = (
      await apple.createAppStoreConnectApiKey({
        relay: context.relay,
        nickname: flags.nickname,
        allAppsVisible: flags['all-apps-visible'],
        roles,
      })
    ).id!;
    try {
      const downloaded = await apple.downloadAppStoreConnectApiKeyPrivateKey({ relay: context.relay, keyId });
      const vendorNumber = await apple
        .listAppStoreConnectVendorNumbers({ relay: context.relay, providerId: context.team!.providerId })
        .then((numbers) => numbers[0])
        // The vendor number only serves sales reports and needs finance access; never block the key on it.
        .catch(() => undefined);
      const data: apple.AppStoreConnectApiKeySecretData = {
        privateKeyP8Base64: Buffer.from(downloaded.privateKeyPem).toString('base64'),
        keyId,
        issuerId: downloaded.issuerId,
        vendorNumber,
        roles: roles.join(','),
        nickname: flags.nickname,
        teamID: teamId,
      };
      // Never replace a secret someone saved under this name since the check above.
      const saved = await context.store.create(
        apple.APP_STORE_CONNECT_API_KEY_SECRET_TYPE,
        secret,
        Object.fromEntries(Object.entries(data).filter(([, value]) => value)) as Record<string, string>,
        // Apple key IDs are unique, so a retry recognizes the empty secret it made itself.
        { ownField: 'keyId' },
      );
      if (!saved.created)
        throw new Error(`the secret ${secret} was saved by someone else meanwhile and is kept`);
      return { keyId, secret, issuerId: downloaded.issuerId };
    } catch (error) {
      throw new Error(
        `Created App Store Connect API key ${keyId}, but saving it failed: ${
          error instanceof Error ? error.message : String(error)
        }. Apple serves its private key only once, so revoke it with lim ios apple revoke-api-key --id ${keyId} and create a new one.`,
      );
    }
  },
});

type AppStoreConnectResponse = {
  data?: { id?: string; attributes?: Record<string, unknown> };
  errors?: { detail?: string; title?: string; code?: string }[];
};

/** The same test apple-auth applies to a stored key: inactive, or carrying either revocation date. */
function apiKeyRevoked(attributes: Record<string, unknown> | undefined): boolean {
  if (attributes?.isActive === false) return true;
  const revokingDate = attributes?.revokingDate ?? attributes?.revocationDate;
  return typeof revokingDate === 'string' && revokingDate !== '';
}

const revokeApiKey = appleAction({
  summary: 'Revoke an App Store Connect API key',
  description:
    'Revokes the key at Apple, the same way the App Store Connect website does, so nothing can sign requests with it again. This cannot be undone. A Limrun secret holding the key stays; delete it with lim secret delete.',
  appStoreConnect: true,
  flags: {
    id: Flags.string({
      description: 'API key ID, such as one list-api-keys or create-api-key returned.',
      required: true,
    }),
  },
  run: async (context, flags) => {
    const teamId = context.team!.teamId;
    // Listing first also primes the session's CSRF context, which Apple requires on the change below.
    const key = (await apple.listAppStoreConnectApiKeys({ relay: context.relay })).find(
      (item) => item.id === flags.id,
    );
    if (!key) throw new Error(`Team ${teamId} has no App Store Connect API key ${flags.id}.`);
    if (apiKeyRevoked(key.attributes)) return { keyId: flags.id, revoked: true, alreadyRevoked: true };
    const response = await context.relay.request<AppStoreConnectResponse>('appstoreconnect', {
      method: 'PATCH',
      path: `/iris/v1/apiKeys/${encodeURIComponent(flags.id)}`,
      payload: { data: { type: 'apiKeys', id: flags.id, attributes: { isActive: false } } },
    });
    const errors = response.body?.errors ?? [];
    if (errors.length || response.status < 200 || response.status >= 300) {
      const detail = errors
        .map((error) => error.detail ?? error.title ?? error.code)
        .filter(Boolean)
        .join('; ');
      throw new Error(
        `Revoking App Store Connect API key ${flags.id} failed: ${detail || `HTTP ${response.status}`}`,
      );
    }
    return { keyId: flags.id, revoked: true, alreadyRevoked: false };
  },
});

export const COMMANDS = {
  'ios:apple:list-developer-keys': listDeveloperKeys,
  'ios:apple:create-developer-key': createDeveloperKey,
  'ios:apple:get-developer-key': getDeveloperKey,
  'ios:apple:download-developer-key': downloadDeveloperKey,
  'ios:apple:revoke-developer-key': revokeDeveloperKey,
  'ios:apple:list-api-keys': listApiKeys,
  'ios:apple:create-api-key': createApiKey,
  'ios:apple:revoke-api-key': revokeApiKey,
};
