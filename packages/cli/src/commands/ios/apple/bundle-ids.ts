import { Flags } from '@oclif/core';
import * as apple from '@limrun/apple-auth';
import { appleAction } from '../../../lib/store-action-command';

// lim ios apple actions for bundle IDs, their capabilities, and their service assignments.

const listBundleIds = appleAction({
  summary: 'List bundle IDs',
  flags: {
    platform: Flags.string({ description: 'Developer Portal namespace.', options: ['ios', 'mac'] }),
    search: Flags.string({ description: 'Filter bundle IDs by identifier or name.' }),
  },
  run: async (context, flags) =>
    apple.listAppleBundleIDs({
      relay: context.relay,
      teamId: context.team!.teamId,
      platform: flags.platform as 'ios' | 'mac' | undefined,
      search: flags['search'],
    }),
});

const createBundleId = appleAction({
  summary: 'Create bundle ID',
  flags: {
    platform: Flags.string({ description: 'Developer Portal namespace.', options: ['ios', 'mac'] }),
    'bundle-id': Flags.string({ description: 'Bundle identifier, such as com.example.app.', required: true }),
    name: Flags.string({ description: 'Resource display name.' }),
  },
  run: async (context, flags) =>
    apple.createAppleBundleID({
      relay: context.relay,
      teamId: context.team!.teamId,
      platform: flags.platform as 'ios' | 'mac' | undefined,
      bundleId: flags['bundle-id'],
      name: flags['name'],
    }),
});

const getBundleId = appleAction({
  summary: 'Get bundle ID',
  flags: {
    platform: Flags.string({ description: 'Developer Portal namespace.', options: ['ios', 'mac'] }),
    id: Flags.string({ description: 'Opaque App ID record ID, not a bundle identifier.', required: true }),
  },
  run: async (context, flags) =>
    apple.getAppleBundleIDDetails({
      relay: context.relay,
      teamId: context.team!.teamId,
      platform: flags.platform as 'ios' | 'mac' | undefined,
      appIdId: flags['id'],
    }),
});

const renameBundleId = appleAction({
  summary: 'Rename bundle ID',
  flags: {
    platform: Flags.string({ description: 'Developer Portal namespace.', options: ['ios', 'mac'] }),
    id: Flags.string({ description: 'Opaque Apple record ID.', required: true }),
    name: Flags.string({ description: 'Resource display name.', required: true }),
  },
  run: async (context, flags) =>
    apple.renameAppleBundleID({
      relay: context.relay,
      teamId: context.team!.teamId,
      platform: flags.platform as 'ios' | 'mac' | undefined,
      appIdId: flags['id'],
      name: flags['name'],
    }),
});

const deleteBundleId = appleAction({
  summary: 'Delete bundle ID',
  flags: {
    platform: Flags.string({ description: 'Developer Portal namespace.', options: ['ios', 'mac'] }),
    id: Flags.string({ description: 'Opaque App ID record ID, not a bundle identifier.', required: true }),
  },
  run: async (context, flags) =>
    apple.deleteAppleBundleID({
      relay: context.relay,
      teamId: context.team!.teamId,
      platform: flags.platform as 'ios' | 'mac' | undefined,
      appIdId: flags['id'],
    }),
});

const updateAppService = appleAction({
  summary: 'Update app service',
  flags: {
    id: Flags.string({ description: 'Opaque App ID record ID.', required: true }),
    'feature-type': Flags.string({
      description: 'Apple capability ID, such as push or APG3427HIY.',
      required: true,
    }),
    'feature-value': Flags.string({
      description: 'true or false for a boolean, otherwise a string.',
      required: true,
    }),
  },
  run: async (context, flags) =>
    apple.updateAppleAppService({
      relay: context.relay,
      teamId: context.team!.teamId,
      appIdId: flags.id,
      featureType: flags['feature-type'],
      featureValue:
        flags['feature-value'] === 'true' ? true
        : flags['feature-value'] === 'false' ? false
        : flags['feature-value'],
    }),
});

const assignAppGroups = appleAction({
  summary: 'Assign app groups',
  description:
    'Replaces the complete assignment set. Read existing assignments before adding one. Does not enable capabilities or regenerate profiles.',
  flags: {
    id: Flags.string({ description: 'Opaque App ID record ID.', required: true }),
    'resource-id': Flags.string({
      description: 'Complete desired set of opaque resource IDs. Repeat for each assignment.',
      multiple: true,
    }),
    clear: Flags.boolean({ description: 'Remove every assignment. Exclusive with --resource-id.' }),
  },
  run: async (context, flags) => {
    if (flags.clear ? flags['resource-id']?.length : !flags['resource-id']?.length)
      throw new Error('Provide --resource-id or --clear, exclusively.');
    return apple.assignAppleAppGroups({
      relay: context.relay,
      teamId: context.team!.teamId,
      appIdId: flags.id,
      applicationGroups: flags['resource-id'] ?? [],
    });
  },
});

const assignCloudContainers = appleAction({
  summary: 'Assign cloud containers',
  description:
    'Replaces the complete assignment set. Read existing assignments before adding one. Does not enable capabilities or regenerate profiles.',
  flags: {
    id: Flags.string({ description: 'Opaque App ID record ID.', required: true }),
    'resource-id': Flags.string({
      description: 'Complete desired set of opaque resource IDs. Repeat for each assignment.',
      multiple: true,
    }),
    clear: Flags.boolean({ description: 'Remove every assignment. Exclusive with --resource-id.' }),
  },
  run: async (context, flags) => {
    if (flags.clear ? flags['resource-id']?.length : !flags['resource-id']?.length)
      throw new Error('Provide --resource-id or --clear, exclusively.');
    return apple.assignAppleCloudContainers({
      relay: context.relay,
      teamId: context.team!.teamId,
      appIdId: flags.id,
      cloudContainers: flags['resource-id'] ?? [],
    });
  },
});

const assignMerchantIds = appleAction({
  summary: 'Assign merchant IDs',
  description:
    'Replaces the complete assignment set. Read existing assignments before adding one. Does not enable capabilities or regenerate profiles.',
  flags: {
    platform: Flags.string({ description: 'Developer Portal namespace.', options: ['ios', 'mac'] }),
    id: Flags.string({ description: 'Opaque App ID record ID.', required: true }),
    'resource-id': Flags.string({
      description: 'Complete desired set of opaque resource IDs. Repeat for each assignment.',
      multiple: true,
    }),
    clear: Flags.boolean({ description: 'Remove every assignment. Exclusive with --resource-id.' }),
  },
  run: async (context, flags) => {
    if (flags.clear ? flags['resource-id']?.length : !flags['resource-id']?.length)
      throw new Error('Provide --resource-id or --clear, exclusively.');
    return apple.assignAppleMerchantIDs({
      relay: context.relay,
      teamId: context.team!.teamId,
      platform: flags.platform as 'ios' | 'mac' | undefined,
      appIdId: flags.id,
      omcIds: flags['resource-id'] ?? [],
    });
  },
});

export const COMMANDS = {
  'ios:apple:list-bundle-ids': listBundleIds,
  'ios:apple:create-bundle-id': createBundleId,
  'ios:apple:get-bundle-id': getBundleId,
  'ios:apple:rename-bundle-id': renameBundleId,
  'ios:apple:delete-bundle-id': deleteBundleId,
  'ios:apple:update-app-service': updateAppService,
  'ios:apple:assign-app-groups': assignAppGroups,
  'ios:apple:assign-cloud-containers': assignCloudContainers,
  'ios:apple:assign-merchant-ids': assignMerchantIds,
};
