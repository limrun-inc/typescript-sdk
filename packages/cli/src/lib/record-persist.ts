import type { PersistOption } from '@limrun/api';
import { Errors, Flags } from '@oclif/core';
import type { DesktopPlatform } from './desktop-platform';
import { parseDurationSeconds } from './duration';

/** The --persist and --persist-ttl flags of `lim <platform> record`. */
export function recordPersistFlags(platform: 'ios' | 'android' | DesktopPlatform) {
  return {
    persist: Flags.boolean({
      description: `Persist the recording to Limrun storage when it stops or the instance terminates. Applies to start. List results with \`lim ${platform} recordings\`.`,
      default: false,
    }),
    'persist-ttl': Flags.string({
      description:
        'How long the persisted recording is kept, as a duration like 72h or 90m. Requires --persist. Defaults to 72h.',
    }),
  };
}

/**
 * The persist option --persist and --persist-ttl ask for. It refuses them where they don't apply,
 * before the command reaches the instance.
 */
export function recordPersist(
  flags: { persist: boolean; 'persist-ttl'?: string | undefined },
  action: string,
): PersistOption | undefined {
  if (flags['persist-ttl'] && !flags.persist) Errors.error('--persist-ttl requires --persist.');
  if (flags.persist && action !== 'start') Errors.error('--persist only applies to the `start` action.');
  if (!flags.persist) return undefined;
  return flags['persist-ttl'] ? { ttlSeconds: parseDurationSeconds(flags['persist-ttl']) } : true;
}

/** The JSON fields and message that report a started recording and how long it is kept. */
export function recordStarted(
  recordingId: string,
  persist: PersistOption | undefined,
  ttl: string | undefined,
) {
  return {
    fields: {
      persist: Boolean(persist),
      persistTtlSeconds: typeof persist === 'object' ? persist.ttlSeconds : undefined,
    },
    message:
      persist ?
        `Recording ${recordingId} started; it will be persisted for ${ttl ?? '72h'} when it stops.`
      : `Recording started: ${recordingId}`,
  };
}
