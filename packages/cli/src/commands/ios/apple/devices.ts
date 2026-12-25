import { Flags } from '@oclif/core';
import * as apple from '@limrun/apple-auth';
import { appleAction } from '../../../lib/store-action-command';

// lim ios apple actions for registered devices.

const listDevices = appleAction({
  summary: 'List devices',
  flags: {
    platform: Flags.string({ description: 'Developer Portal namespace.', options: ['ios', 'mac'] }),
    udid: Flags.string({ description: 'Device UDID.' }),
    'device-class': Flags.string({ description: 'Apple device class filter.' }),
    'include-disabled': Flags.boolean({ description: 'Include disabled devices.' }),
  },
  run: async (context, flags) =>
    apple.listAppleDevices({
      relay: context.relay,
      teamId: context.team!.teamId,
      platform: flags.platform as 'ios' | 'mac' | undefined,
      deviceUDID: flags['udid'],
      deviceClass: flags['device-class'],
      includeDisabled: flags['include-disabled'],
    }),
});

const registerDevice = appleAction({
  summary: 'Register device',
  flags: {
    platform: Flags.string({ description: 'Developer Portal namespace.', options: ['ios', 'mac'] }),
    udid: Flags.string({ description: 'Device UDID.', required: true }),
    name: Flags.string({ description: 'Resource display name.' }),
  },
  run: async (context, flags) =>
    apple.registerAppleDevice({
      relay: context.relay,
      teamId: context.team!.teamId,
      platform: flags.platform as 'ios' | 'mac' | undefined,
      deviceUDID: flags['udid'],
      name: flags['name'],
    }),
});

const enableDevice = appleAction({
  summary: 'Enable device',
  flags: {
    platform: Flags.string({ description: 'Developer Portal namespace.', options: ['ios', 'mac'] }),
    id: Flags.string({ description: 'Opaque Apple record ID.', required: true }),
    udid: Flags.string({ description: 'Device UDID.', required: true }),
  },
  run: async (context, flags) =>
    apple.enableAppleDevice({
      relay: context.relay,
      teamId: context.team!.teamId,
      platform: flags.platform as 'ios' | 'mac' | undefined,
      deviceId: flags['id'],
      deviceUDID: flags['udid'],
    }),
});

const deleteDevice = appleAction({
  summary: 'Delete device',
  flags: {
    platform: Flags.string({ description: 'Developer Portal namespace.', options: ['ios', 'mac'] }),
    id: Flags.string({ description: 'Opaque Apple record ID.', required: true }),
  },
  run: async (context, flags) =>
    apple.deleteAppleDevice({
      relay: context.relay,
      teamId: context.team!.teamId,
      platform: flags.platform as 'ios' | 'mac' | undefined,
      deviceId: flags['id'],
    }),
});

export const COMMANDS = {
  'ios:apple:list-devices': listDevices,
  'ios:apple:register-device': registerDevice,
  'ios:apple:enable-device': enableDevice,
  'ios:apple:delete-device': deleteDevice,
};
