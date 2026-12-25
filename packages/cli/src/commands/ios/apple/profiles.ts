import { Flags } from '@oclif/core';
import * as apple from '@limrun/apple-auth';
import { parseProvisioningProfileBytes } from '@limrun/apple-auth';
import { appleAction } from '../../../lib/store-action-command';
import { savePrivateFile, downloadBytes } from '../../../lib/store-output';
import { readFile } from 'node:fs/promises';
import { BaseCommand } from '../../../base-command';

// lim ios apple actions for provisioning profiles.

const listProfiles = appleAction({
  summary: 'List profiles',
  flags: {
    platform: Flags.string({ description: 'Developer Portal namespace.', options: ['ios', 'mac'] }),
    'profile-kind': Flags.string({
      description: 'Provisioning profile kind.',
      options: ['development', 'adhoc', 'appstore'],
    }),
    'bundle-id': Flags.string({ description: 'Bundle identifier, such as com.example.app.' }),
  },
  run: async (context, flags) =>
    apple.listAppleProfiles({
      relay: context.relay,
      teamId: context.team!.teamId,
      platform: flags.platform as 'ios' | 'mac' | undefined,
      profileKind: flags['profile-kind'] as apple.AppleProfileKind | undefined,
      bundleId: flags['bundle-id'],
    }),
});

const createProfile = appleAction({
  summary: 'Create profile',
  flags: {
    platform: Flags.string({ description: 'Developer Portal namespace.', options: ['ios', 'mac'] }),
    'app-id': Flags.string({ description: 'Opaque App ID record ID.', required: true }),
    'certificate-id': Flags.string({
      description: 'Certificate ID. Repeat for each certificate.',
      required: true,
      multiple: true,
    }),
    'device-id': Flags.string({
      description: 'Device record ID. Repeat to retain all desired devices.',
      multiple: true,
    }),
    'profile-kind': Flags.string({
      description: 'Provisioning profile kind.',
      options: ['development', 'adhoc', 'appstore'],
    }),
    'bundle-id': Flags.string({ description: 'Bundle identifier, such as com.example.app.', required: true }),
    name: Flags.string({ description: 'Resource display name.' }),
  },
  run: async (context, flags) =>
    apple.createAppleProfile({
      relay: context.relay,
      teamId: context.team!.teamId,
      platform: flags.platform as 'ios' | 'mac' | undefined,
      profileKind: flags['profile-kind'] as apple.AppleProfileKind | undefined,
      appIdId: flags['app-id'],
      certificateIds: flags['certificate-id'],
      deviceIds: flags['device-id'],
      bundleId: flags['bundle-id'],
      name: flags.name,
    }),
});

const getProfile = appleAction({
  summary: 'Get profile',
  flags: {
    platform: Flags.string({ description: 'Developer Portal namespace.', options: ['ios', 'mac'] }),
    id: Flags.string({ description: 'Opaque Apple record ID.', required: true }),
  },
  run: async (context, flags) =>
    apple.getAppleProfileDetails({
      relay: context.relay,
      teamId: context.team!.teamId,
      platform: flags.platform as 'ios' | 'mac' | undefined,
      profileId: flags['id'],
    }),
});

const regenerateProfile = appleAction({
  summary: 'Regenerate profile',
  flags: {
    platform: Flags.string({ description: 'Developer Portal namespace.', options: ['ios', 'mac'] }),
    'app-id': Flags.string({ description: 'Opaque App ID record ID.', required: true }),
    'certificate-id': Flags.string({
      description: 'Certificate ID. Repeat for each certificate.',
      required: true,
      multiple: true,
    }),
    'device-id': Flags.string({
      description: 'Device record ID. Repeat to retain all desired devices.',
      multiple: true,
    }),
    id: Flags.string({ description: 'Opaque Apple record ID.', required: true }),
    name: Flags.string({ description: 'Resource display name.', required: true }),
    'distribution-type': Flags.string({
      description: 'distribution type',
      required: true,
      options: ['limited', 'adhoc', 'store', 'inhouse', 'direct'],
    }),
    'sub-platform': Flags.string({ description: 'Apple provisioning subplatform.' }),
    template: Flags.string({ description: 'Apple provisioning template.' }),
  },
  run: async (context, flags) =>
    apple.regenerateAppleProfile({
      relay: context.relay,
      teamId: context.team!.teamId,
      platform: flags.platform as 'ios' | 'mac' | undefined,
      profileId: flags.id,
      name: flags.name,
      appIdId: flags['app-id'],
      certificateIds: flags['certificate-id'],
      deviceIds: flags['device-id'],
      distributionType: flags['distribution-type'] as apple.RegenerateAppleProfileOptions['distributionType'],
      subPlatform: flags['sub-platform'],
      template: flags.template,
    }),
});

const downloadProfile = appleAction({
  summary: 'Download profile',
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
        await apple.downloadAppleProfile({
          relay: context.relay,
          teamId: context.team!.teamId,
          platform: flags.platform as 'ios' | 'mac' | undefined,
          profileId: flags['id'],
        }),
      ),
    ),
});

const deleteProfile = appleAction({
  summary: 'Delete profile',
  flags: {
    platform: Flags.string({ description: 'Developer Portal namespace.', options: ['ios', 'mac'] }),
    id: Flags.string({ description: 'Opaque Apple record ID.', required: true }),
  },
  run: async (context, flags) =>
    apple.deleteAppleProfile({
      relay: context.relay,
      teamId: context.team!.teamId,
      platform: flags.platform as 'ios' | 'mac' | undefined,
      profileId: flags['id'],
    }),
});

const saveProfile = appleAction({
  summary: "Save a provisioning profile in your organization's Limrun secrets",
  flags: {
    id: Flags.string({ description: 'Opaque Apple record ID.', required: true }),
  },
  run: async (context, flags) => {
    const saved = await apple.saveAppleProfileSecret({
      relay: context.relay,
      teamId: context.team!.teamId,
      profileId: flags.id,
      secretStore: context.store,
    });
    return { type: saved.type, secret: saved.name };
  },
});

class InspectAppleProfile extends BaseCommand {
  static summary = 'Read a local provisioning profile without signing in';
  static flags = {
    ...BaseCommand.baseFlags,
    file: Flags.string({ description: 'Provisioning profile file.', required: true }),
  };
  async run(): Promise<void> {
    const { flags } = await this.parse(InspectAppleProfile);
    this.setParsedFlags(flags);
    this.outputJson(parseProvisioningProfileBytes(await readFile(flags.file)));
  }
}

export const COMMANDS = {
  'ios:apple:list-profiles': listProfiles,
  'ios:apple:create-profile': createProfile,
  'ios:apple:get-profile': getProfile,
  'ios:apple:regenerate-profile': regenerateProfile,
  'ios:apple:download-profile': downloadProfile,
  'ios:apple:delete-profile': deleteProfile,
  'ios:apple:save-profile': saveProfile,
  'ios:apple:inspect-profile': InspectAppleProfile,
};
