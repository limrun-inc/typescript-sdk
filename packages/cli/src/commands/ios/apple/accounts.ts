import * as apple from '@limrun/apple-auth';
import { appleAction } from '../../../lib/store-action-command';
import { Flags } from '@oclif/core';

// lim ios apple actions for teams, agreements, App Store Connect accounts and app records.

const listTeams = appleAction({
  summary: 'List teams',
  selectTeam: false,
  flags: {},
  run: async (context) => apple.listAppleTeams({ relay: context.relay }),
});

const listPendingAgreements = appleAction({
  summary: 'List pending agreements',
  flags: {
    language: Flags.string({ description: 'Agreement language code. Defaults to en.' }),
  },
  run: async (context, flags) =>
    apple.listApplePendingAgreements({
      relay: context.relay,
      teamId: context.team!.teamId,
      language: flags['language'],
    }),
});

const getIssuerId = appleAction({
  summary: 'Get the App Store Connect issuer ID',
  appStoreConnect: true,
  flags: {},
  run: async (context) => (async () => ({ id: await apple.fetchAppStoreConnectIssuerId(context.relay) }))(),
});

const getProviderId = appleAction({
  summary: 'Get the App Store Connect provider ID',
  appStoreConnect: true,
  flags: {},
  run: async (context) => (async () => ({ id: await apple.fetchAppStoreConnectProviderId(context.relay) }))(),
});

const listVendorNumbers = appleAction({
  summary: 'List vendor numbers',
  appStoreConnect: true,
  flags: {},
  run: async (context) => apple.listAppStoreConnectVendorNumbers({ relay: context.relay }),
});

const findApp = appleAction({
  summary: 'Find app',
  appStoreConnect: true,
  flags: {
    'bundle-id': Flags.string({ description: 'Bundle identifier, such as com.example.app.', required: true }),
  },
  run: async (context, flags) => ({
    app: (await apple.findAppStoreConnectApp({ relay: context.relay, bundleId: flags['bundle-id'] })) ?? null,
  }),
});

const createApp = appleAction({
  summary: 'Create app',
  appStoreConnect: true,
  flags: {
    'bundle-id': Flags.string({ description: 'Bundle identifier, such as com.example.app.', required: true }),
    name: Flags.string({ description: 'Resource display name.', required: true }),
    sku: Flags.string({ description: 'Unique app SKU. Defaults to the bundle identifier.' }),
    'primary-locale': Flags.string({ description: 'Primary App Store locale. Defaults to en-US.' }),
    'version-string': Flags.string({ description: 'First App Store version. Defaults to 1.0.' }),
  },
  run: async (context, flags) =>
    apple.createAppStoreConnectApp({
      relay: context.relay,
      bundleId: flags['bundle-id'],
      name: flags['name'],
      sku: flags['sku'],
      primaryLocale: flags['primary-locale'],
      versionString: flags['version-string'],
    }),
});

const ensureApp = appleAction({
  summary: 'Ensure app',
  appStoreConnect: true,
  flags: {
    'bundle-id': Flags.string({ description: 'Bundle identifier, such as com.example.app.', required: true }),
    name: Flags.string({ description: 'Resource display name.', required: true }),
    sku: Flags.string({ description: 'Unique app SKU. Defaults to the bundle identifier.' }),
    'primary-locale': Flags.string({ description: 'Primary App Store locale. Defaults to en-US.' }),
    'version-string': Flags.string({ description: 'First App Store version. Defaults to 1.0.' }),
  },
  run: async (context, flags) =>
    apple.ensureAppStoreConnectApp({
      relay: context.relay,
      bundleId: flags['bundle-id'],
      name: flags['name'],
      sku: flags['sku'],
      primaryLocale: flags['primary-locale'],
      versionString: flags['version-string'],
    }),
});

export const COMMANDS = {
  'ios:apple:list-teams': listTeams,
  'ios:apple:list-pending-agreements': listPendingAgreements,
  'ios:apple:get-issuer-id': getIssuerId,
  'ios:apple:get-provider-id': getProviderId,
  'ios:apple:list-vendor-numbers': listVendorNumbers,
  'ios:apple:find-app': findApp,
  'ios:apple:create-app': createApp,
  'ios:apple:ensure-app': ensureApp,
};
