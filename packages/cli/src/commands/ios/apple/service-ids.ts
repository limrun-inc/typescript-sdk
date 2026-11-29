import * as apple from '@limrun/apple-auth';
import { appleAction } from '../../../lib/store-action-command';
import { Flags } from '@oclif/core';
import { savePrivateFile, downloadBytes } from '../../../lib/store-output';

// lim ios apple actions for App Groups, iCloud containers, merchant IDs and domains, pass type IDs, and website push IDs.

const listAppGroups = appleAction({
  summary: 'List app groups',
  flags: {},
  run: async (context) => apple.listAppleAppGroups({ relay: context.relay, teamId: context.team!.teamId }),
});

const createAppGroup = appleAction({
  summary: 'Create app group',
  flags: {
    identifier: Flags.string({ description: 'Identifier string for the resource.', required: true }),
    name: Flags.string({ description: 'Resource display name.' }),
  },
  run: async (context, flags) =>
    apple.createAppleAppGroup({
      relay: context.relay,
      teamId: context.team!.teamId,
      identifier: flags['identifier'],
      name: flags['name'],
    }),
});

const ensureAppGroup = appleAction({
  summary: 'Ensure app group',
  flags: {
    identifier: Flags.string({ description: 'Identifier string for the resource.', required: true }),
    name: Flags.string({ description: 'Resource display name.' }),
  },
  run: async (context, flags) =>
    apple.ensureAppleAppGroup({
      relay: context.relay,
      teamId: context.team!.teamId,
      identifier: flags['identifier'],
      name: flags['name'],
    }),
});

const deleteAppGroup = appleAction({
  summary: 'Delete app group',
  flags: {
    id: Flags.string({ description: 'Opaque Apple record ID.', required: true }),
  },
  run: async (context, flags) =>
    apple.deleteAppleAppGroup({
      relay: context.relay,
      teamId: context.team!.teamId,
      applicationGroup: flags['id'],
    }),
});

const listCloudContainers = appleAction({
  summary: 'List cloud containers',
  flags: {},
  run: async (context) =>
    apple.listAppleCloudContainers({ relay: context.relay, teamId: context.team!.teamId }),
});

const createCloudContainer = appleAction({
  summary: 'Create cloud container',
  flags: {
    identifier: Flags.string({ description: 'Identifier string for the resource.', required: true }),
    name: Flags.string({ description: 'Resource display name.' }),
  },
  run: async (context, flags) =>
    apple.createAppleCloudContainer({
      relay: context.relay,
      teamId: context.team!.teamId,
      identifier: flags['identifier'],
      name: flags['name'],
    }),
});

const listMerchantIds = appleAction({
  summary: 'List merchant IDs',
  flags: {
    platform: Flags.string({ description: 'Developer Portal namespace.', options: ['ios', 'mac'] }),
  },
  run: async (context, flags) =>
    apple.listAppleMerchantIDs({
      relay: context.relay,
      teamId: context.team!.teamId,
      platform: flags.platform as 'ios' | 'mac' | undefined,
    }),
});

const createMerchantId = appleAction({
  summary: 'Create merchant ID',
  flags: {
    platform: Flags.string({ description: 'Developer Portal namespace.', options: ['ios', 'mac'] }),
    identifier: Flags.string({ description: 'Identifier string for the resource.', required: true }),
    name: Flags.string({ description: 'Resource display name.' }),
  },
  run: async (context, flags) =>
    apple.createAppleMerchantID({
      relay: context.relay,
      teamId: context.team!.teamId,
      platform: flags.platform as 'ios' | 'mac' | undefined,
      identifier: flags['identifier'],
      name: flags['name'],
    }),
});

const deleteMerchantId = appleAction({
  summary: 'Delete merchant ID',
  flags: {
    platform: Flags.string({ description: 'Developer Portal namespace.', options: ['ios', 'mac'] }),
    id: Flags.string({ description: 'Opaque Apple record ID.', required: true }),
  },
  run: async (context, flags) =>
    apple.deleteAppleMerchantID({
      relay: context.relay,
      teamId: context.team!.teamId,
      platform: flags.platform as 'ios' | 'mac' | undefined,
      omcId: flags['id'],
    }),
});

const listMerchantDomains = appleAction({
  summary: 'List merchant domains',
  flags: {
    platform: Flags.string({ description: 'Developer Portal namespace.', options: ['ios', 'mac'] }),
    'merchant-id': Flags.string({ description: 'Opaque Apple merchant record ID.', required: true }),
  },
  run: async (context, flags) =>
    apple.listAppleMerchantDomains({
      relay: context.relay,
      teamId: context.team!.teamId,
      platform: flags.platform as 'ios' | 'mac' | undefined,
      merchantId: flags['merchant-id'],
    }),
});

const registerMerchantDomain = appleAction({
  summary: 'Register merchant domain',
  flags: {
    platform: Flags.string({ description: 'Developer Portal namespace.', options: ['ios', 'mac'] }),
    'merchant-id': Flags.string({ description: 'Opaque Apple merchant record ID.', required: true }),
    'domain-name': Flags.string({ description: 'Merchant website domain.', required: true }),
  },
  run: async (context, flags) =>
    apple.registerAppleMerchantDomain({
      relay: context.relay,
      teamId: context.team!.teamId,
      platform: flags.platform as 'ios' | 'mac' | undefined,
      merchantId: flags['merchant-id'],
      domainName: flags['domain-name'],
    }),
});

const downloadMerchantDomainVerification = appleAction({
  summary: 'Download merchant domain verification',
  flags: {
    platform: Flags.string({ description: 'Developer Portal namespace.', options: ['ios', 'mac'] }),
    id: Flags.string({ description: 'Opaque Apple record ID.', required: true }),
    output: Flags.string({
      description: 'Destination file. Must not exist; written with mode 0600.',
      required: true,
    }),
  },
  run: async (context, flags) =>
    savePrivateFile(flags.output, async () =>
      downloadBytes(
        await apple.downloadAppleMerchantDomainVerification({
          relay: context.relay,
          teamId: context.team!.teamId,
          platform: flags.platform as 'ios' | 'mac' | undefined,
          domainId: flags['id'],
        }),
      ),
    ),
});

const verifyMerchantDomain = appleAction({
  summary: 'Verify merchant domain',
  flags: {
    platform: Flags.string({ description: 'Developer Portal namespace.', options: ['ios', 'mac'] }),
    id: Flags.string({ description: 'Opaque Apple record ID.', required: true }),
  },
  run: async (context, flags) =>
    apple.verifyAppleMerchantDomain({
      relay: context.relay,
      teamId: context.team!.teamId,
      platform: flags.platform as 'ios' | 'mac' | undefined,
      domainId: flags['id'],
    }),
});

const deleteMerchantDomain = appleAction({
  summary: 'Delete merchant domain',
  flags: {
    platform: Flags.string({ description: 'Developer Portal namespace.', options: ['ios', 'mac'] }),
    id: Flags.string({ description: 'Opaque Apple record ID.', required: true }),
    'merchant-id': Flags.string({ description: 'Opaque Apple merchant record ID.', required: true }),
  },
  run: async (context, flags) =>
    apple.deleteAppleMerchantDomain({
      relay: context.relay,
      teamId: context.team!.teamId,
      platform: flags.platform as 'ios' | 'mac' | undefined,
      domainId: flags['id'],
      merchantId: flags['merchant-id'],
    }),
});

const listPassTypeIds = appleAction({
  summary: 'List pass type IDs',
  flags: {},
  run: async (context) => apple.listApplePassTypeIDs({ relay: context.relay, teamId: context.team!.teamId }),
});

const createPassTypeId = appleAction({
  summary: 'Create pass type ID',
  flags: {
    identifier: Flags.string({ description: 'Identifier string for the resource.', required: true }),
    name: Flags.string({ description: 'Resource display name.' }),
  },
  run: async (context, flags) =>
    apple.createApplePassTypeID({
      relay: context.relay,
      teamId: context.team!.teamId,
      identifier: flags['identifier'],
      name: flags['name'],
    }),
});

const deletePassTypeId = appleAction({
  summary: 'Delete pass type ID',
  flags: {
    id: Flags.string({ description: 'Opaque Apple record ID.', required: true }),
  },
  run: async (context, flags) =>
    apple.deleteApplePassTypeID({
      relay: context.relay,
      teamId: context.team!.teamId,
      passTypeId: flags['id'],
    }),
});

const listWebsitePushIds = appleAction({
  summary: 'List website push IDs',
  flags: {
    platform: Flags.string({ description: 'Developer Portal namespace.', options: ['ios', 'mac'] }),
  },
  run: async (context, flags) =>
    apple.listAppleWebsitePushIDs({
      relay: context.relay,
      teamId: context.team!.teamId,
      platform: flags.platform as 'ios' | 'mac' | undefined,
    }),
});

const createWebsitePushId = appleAction({
  summary: 'Create website push ID',
  flags: {
    platform: Flags.string({ description: 'Developer Portal namespace.', options: ['ios', 'mac'] }),
    identifier: Flags.string({ description: 'Identifier string for the resource.', required: true }),
    name: Flags.string({ description: 'Resource display name.' }),
  },
  run: async (context, flags) =>
    apple.createAppleWebsitePushID({
      relay: context.relay,
      teamId: context.team!.teamId,
      platform: flags.platform as 'ios' | 'mac' | undefined,
      identifier: flags['identifier'],
      name: flags['name'],
    }),
});

const deleteWebsitePushId = appleAction({
  summary: 'Delete website push ID',
  flags: {
    platform: Flags.string({ description: 'Developer Portal namespace.', options: ['ios', 'mac'] }),
    id: Flags.string({ description: 'Opaque Apple record ID.', required: true }),
  },
  run: async (context, flags) =>
    apple.deleteAppleWebsitePushID({
      relay: context.relay,
      teamId: context.team!.teamId,
      platform: flags.platform as 'ios' | 'mac' | undefined,
      websitePushId: flags['id'],
    }),
});

export const COMMANDS = {
  'ios:apple:list-app-groups': listAppGroups,
  'ios:apple:create-app-group': createAppGroup,
  'ios:apple:ensure-app-group': ensureAppGroup,
  'ios:apple:delete-app-group': deleteAppGroup,
  'ios:apple:list-cloud-containers': listCloudContainers,
  'ios:apple:create-cloud-container': createCloudContainer,
  'ios:apple:list-merchant-ids': listMerchantIds,
  'ios:apple:create-merchant-id': createMerchantId,
  'ios:apple:delete-merchant-id': deleteMerchantId,
  'ios:apple:list-merchant-domains': listMerchantDomains,
  'ios:apple:register-merchant-domain': registerMerchantDomain,
  'ios:apple:download-merchant-domain-verification': downloadMerchantDomainVerification,
  'ios:apple:verify-merchant-domain': verifyMerchantDomain,
  'ios:apple:delete-merchant-domain': deleteMerchantDomain,
  'ios:apple:list-pass-type-ids': listPassTypeIds,
  'ios:apple:create-pass-type-id': createPassTypeId,
  'ios:apple:delete-pass-type-id': deletePassTypeId,
  'ios:apple:list-website-push-ids': listWebsitePushIds,
  'ios:apple:create-website-push-id': createWebsitePushId,
  'ios:apple:delete-website-push-id': deleteWebsitePushId,
};
