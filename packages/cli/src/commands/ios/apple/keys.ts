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
  summary: 'Create API key',
  appStoreConnect: true,
  flags: {
    'all-apps-visible': Flags.boolean({
      description: 'Allow the key to see every app.',
      allowNo: true,
      default: true,
    }),
    nickname: Flags.string({ description: 'API key display name.', required: true }),
    role: Flags.string({
      description: 'Role for the API key. Repeat for several roles.',
      options: ['ADMIN', 'APP_MANAGER', 'CUSTOMER_SUPPORT', 'DEVELOPER', 'FINANCE', 'MARKETING', 'SALES'],
      multiple: true,
    }),
  },
  run: async (context, flags) =>
    apple.createAppStoreConnectApiKey({
      relay: context.relay,
      nickname: flags.nickname,
      allAppsVisible: flags['all-apps-visible'],
      roles: flags.role as apple.AppStoreConnectApiKeyRole[] | undefined,
    }),
});

const downloadApiKey = appleAction({
  summary: 'Download API key',
  appStoreConnect: true,
  flags: {
    id: Flags.string({ description: 'Opaque Apple record ID.', required: true }),
    output: Flags.string({ description: 'Destination .p8 file. Must not exist.', required: true }),
  },
  run: async (context, flags) =>
    savePrivateFile(
      flags.output,
      async () =>
        (await apple.downloadAppStoreConnectApiKeyPrivateKey({ relay: context.relay, keyId: flags.id }))
          .privateKeyPem,
      { oneTimeDownload: true },
    ),
});

const ensureApiKey = appleAction({
  summary: "Save an App Store Connect API key for builds in your organization's Limrun secrets",
  description:
    'Reuses the active key the secret <team>/APP_STORE_CONNECT_API_KEY already holds; otherwise creates a key and saves it there. xcode build reads it for cloud signing and --upload-to-appstore, so the key does not stay on this computer. Cloud signing needs an ADMIN key, the default. Requires an Apple team administrator and secret write permission.',
  appStoreConnect: true,
  flags: {
    nickname: Flags.string({ description: 'API key display name.', default: 'Lim CLI' }),
    role: Flags.string({
      description: 'Role for the API key. Repeat for several roles.',
      options: ['ADMIN', 'APP_MANAGER', 'CUSTOMER_SUPPORT', 'DEVELOPER', 'FINANCE', 'MARKETING', 'SALES'],
      multiple: true,
      default: ['ADMIN'],
    }),
  },
  run: async (context, flags) => {
    const result = await apple.ensureAppStoreConnectApiKeySecret({
      relay: context.relay,
      teamId: context.team!.teamId,
      providerId: context.team!.providerId,
      secretStore: context.store,
      nickname: flags.nickname,
      roles: flags.role as apple.AppStoreConnectApiKeyRole[] | undefined,
    });
    return {
      keyId: result.keyId,
      created: result.created,
      secret: apple.appStoreConnectApiKeySecretName(context.team!.teamId),
    };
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
  'ios:apple:download-api-key': downloadApiKey,
  'ios:apple:ensure-api-key': ensureApiKey,
};
