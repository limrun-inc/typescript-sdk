import { Flags } from '@oclif/core';
import { guestPaths, type DesktopPlatform } from './desktop-platform';
import { snapshotCompat } from './desktop-snapshot';

/** Snapshot settings shared by Xcode and Gradle builds. */
export const buildSnapshotFlags = {
  'no-snapshot': Flags.boolean({
    description: 'Create without a disk snapshot. Existing instances keep their snapshot configuration.',
    exclusive: ['snapshot-key', 'snapshot-restore-keys', 'snapshot-ttl'],
  }),
  'snapshot-ttl': Flags.string({
    description:
      'Expire the saved disk snapshot after this duration from publication, for example 12h or 7d. Defaults to 30 days.',
  }),
  'snapshot-key': Flags.string({
    aliases: ['cache-key'],
    description:
      'Disk snapshot key to restore and publish at termination. Defaults to the Git origin host/repository plus the project subdirectory for new instances. Reusing a key replaces its archive. Also used to restore when --snapshot-restore-keys is omitted.',
  }),
  'snapshot-restore-keys': Flags.string({
    aliases: ['cache-restore-keys'],
    description:
      'Comma-separated disk snapshot keys to restore from, tried in this order: exact match first, then keys starting with the given prefix, newest archive first.',
  }),
};

/** Gradle can also encrypt its snapshot with a key the caller holds. */
export const gradleSnapshotFlags = {
  ...buildSnapshotFlags,
  'snapshot-encryption-key': Flags.string({
    env: 'LIM_SNAPSHOT_ENCRYPTION_KEY',
    description:
      'Base64 AES-256 key, 32 random bytes, that encrypts the disk snapshot this instance saves and decrypts the one it restores. Generate one with: openssl rand -base64 32. Limrun stores no copy, so a lost key makes the snapshot unreadable. The key goes only to the instance, which keeps it in memory.',
  }),
};

/**
 * The key of an encrypted Xcode snapshot. It takes no environment variable: macOS, Windows and Gradle
 * users may already set LIM_SNAPSHOT_ENCRYPTION_KEY, and reading it would switch their existing Xcode
 * snapshots to encrypted ones without a word.
 */
const xcodeSnapshotEncryptionKeyFlag = Flags.string({
  description:
    'Base64 AES-256 key, 32 random bytes, that encrypts the disk snapshot the Xcode sandbox saves and decrypts the one it restores. Generate one with: openssl rand -base64 32. Limrun stores no copy, so a lost key makes the snapshot unreadable. The key goes only to the sandbox, which keeps it in memory. Not read from LIM_SNAPSHOT_ENCRYPTION_KEY.',
});

/** Xcode also supports saving selected workspace paths, and encrypting the snapshot. */
export const snapshotFlags = {
  ...buildSnapshotFlags,
  'snapshot-encryption-key': xcodeSnapshotEncryptionKeyFlag,
  'snapshot-paths': Flags.string({
    aliases: ['cache-paths'],
    exclusive: ['no-snapshot'],
    description:
      'Comma-separated project-root-relative paths to include in the disk snapshot, such as "Pods". Defaults to the whole workspace. A restore can land at a different absolute path, so include only content that works anywhere: path-keyed state such as DerivedData or SwiftPM .build rebuilds from scratch. The first publication under a key fixes its path set.',
  }),
};

/**
 * Xcode disk snapshot flags on lim ios create, where --snapshot-key belongs to the simulator and
 * these configure the Xcode sandbox that --xcode creates. The cache-* aliases keep their old meaning.
 */
export const xcodeSnapshotFlags = {
  'no-xcode-snapshot': Flags.boolean({
    description: 'Create the Xcode sandbox without a disk snapshot.',
    exclusive: [
      'xcode-snapshot-key',
      'xcode-snapshot-restore-keys',
      'xcode-snapshot-ttl',
      'xcode-snapshot-paths',
    ],
  }),
  'xcode-snapshot-ttl': Flags.string({
    description:
      "Expire the Xcode sandbox's saved disk snapshot after this duration from publication, for example 12h or 7d. Defaults to 30 days.",
  }),
  'xcode-snapshot-key': Flags.string({
    aliases: ['cache-key'],
    description:
      'Disk snapshot key the Xcode sandbox restores and publishes at termination. Defaults to the Git origin host/repository plus the project subdirectory. Also used to restore when --xcode-snapshot-restore-keys is omitted.',
  }),
  'xcode-snapshot-restore-keys': Flags.string({
    aliases: ['cache-restore-keys'],
    description:
      'Comma-separated disk snapshot keys the Xcode sandbox restores from, tried in this order: exact match first, then keys starting with the given prefix, newest archive first.',
  }),
  'xcode-snapshot-encryption-key': xcodeSnapshotEncryptionKeyFlag,
  'xcode-snapshot-paths': Flags.string({
    aliases: ['cache-paths'],
    description:
      'Comma-separated project-root-relative paths to include in the Xcode disk snapshot, such as "Pods". Defaults to the whole workspace.',
  }),
};

/** The shared snapshot helpers read unprefixed names; this maps the --xcode-snapshot-* values to them. */
export function xcodeSnapshotOptions(flags: {
  'no-xcode-snapshot'?: boolean;
  'xcode-snapshot-ttl'?: string;
  'xcode-snapshot-key'?: string;
  'xcode-snapshot-restore-keys'?: string;
  'xcode-snapshot-paths'?: string;
}) {
  return {
    'no-snapshot': flags['no-xcode-snapshot'],
    'snapshot-ttl': flags['xcode-snapshot-ttl'],
    'snapshot-key': flags['xcode-snapshot-key'],
    'snapshot-restore-keys': flags['xcode-snapshot-restore-keys'],
    'snapshot-paths': flags['xcode-snapshot-paths'],
  };
}

/** Rewrites a shared snapshot error to name the --xcode-snapshot-* flags the user typed. */
export function xcodeSnapshotMessage(message: string): string {
  return message
    .replace(/--no-snapshot/g, '--no-xcode-snapshot')
    .replace(/--snapshot-/g, '--xcode-snapshot-');
}

// A desktop snapshot keeps what the guest changed since it started, so it takes no paths of its own,
// and snapshots are opt-in.
const snapshotContents = {
  macos: 'the home directory, installed apps and tools',
  windows: "the user's profile, installed apps, tools and services",
} as const satisfies Record<DesktopPlatform, string>;

const excludeExamples = {
  macos: '~/**/node_modules,~/MyApp/build',
  windows: '~\\**\\node_modules,C:\\work\\build',
} as const satisfies Record<DesktopPlatform, string>;

/** Disk snapshot flags on lim macos create and lim windows create. */
export function desktopSnapshotFlags(platform: DesktopPlatform) {
  return {
    'snapshot-key': Flags.string({
      description: `Asset name the instance saves its disk snapshot under when it terminates, and restores from when --snapshot-restore-keys is omitted. The snapshot keeps every file the guest changed since it started: ${snapshotContents[platform]}. The instance gets the asset permissions it needs.`,
    }),
    'snapshot-restore-keys': Flags.string({
      description: `Comma-separated snapshot asset names to restore from, tried in this order: exact name first, then the newest name starting with it. A snapshot saved on another ${snapshotCompat[platform]} is skipped for the next key.`,
    }),
    'snapshot-exclude-paths': Flags.string({
      dependsOn: ['snapshot-key'],
      description: `Comma-separated guest paths the disk snapshot leaves out, each with everything under it, such as "${excludeExamples[platform]}". A path is ${guestPaths[platform].form}; * matches within one path segment and ** matches any number of segments. A restore of the snapshot leaves those paths as the new instance has them.`,
    }),
    'snapshot-encryption-key': Flags.string({
      env: 'LIM_SNAPSHOT_ENCRYPTION_KEY',
      description:
        'Base64 AES-256 key, 32 random bytes, that encrypts the disk snapshot this instance saves and decrypts the one it restores. Generate one with: openssl rand -base64 32. Limrun stores no copy, so a lost key makes the snapshot unreadable. The key goes only to the instance, which keeps it in memory.',
    }),
  };
}

export const waitSnapshotFlag = Flags.boolean({
  aliases: ['wait-cache'],
  description:
    'Wait for the disk snapshot to finish publishing, reporting each phase. Deletion returns as soon as it is accepted otherwise, while publication continues in the background.',
  default: false,
});
