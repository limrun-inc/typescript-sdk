import { Flags } from '@oclif/core';
import * as apple from '@limrun/apple-auth';
import { appleAction } from '../../../lib/store-action-command';

export default appleAction({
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
