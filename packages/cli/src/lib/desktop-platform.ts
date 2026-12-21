import { Flags } from '@oclif/core';

/** The virtual machine platforms whose commands share an implementation. */
export type DesktopPlatform = 'macos' | 'windows';

/**
 * The platforms whose screen, recording and file commands share an implementation: the virtual
 * machines and Chrome, whose daemon speaks their protocol. Chrome has no guest to run commands in,
 * and its files live in one folder the browser shares.
 */
export type ScreenPlatform = DesktopPlatform | 'chrome';

/** How messages name each platform. */
export const desktopLabels = {
  macos: 'macOS',
  windows: 'Windows',
  chrome: 'Chrome',
} as const satisfies Record<ScreenPlatform, string>;

/** The --id flag of a platform's commands. */
export function desktopIdFlag(platform: ScreenPlatform) {
  const label = desktopLabels[platform];
  return Flags.string({
    description: `${label} instance ID. Defaults to the last created ${label} instance.`,
  });
}

/** How each platform's guest paths read, for help text. */
export const guestPaths = {
  macos: {
    /** Where a relative guest path starts. */
    home: "the guest user's home",
    /** How a guest path may be given. */
    form: "absolute or relative to the guest user's home",
  },
  windows: {
    home: "the logged-on user's profile folder",
    form: "absolute, such as C:\\work, or relative to the logged-on user's profile folder",
  },
  chrome: {
    home: "the browser's folder, /var/lib/limchrome/files",
    form: 'relative to /var/lib/limchrome/files, or absolute inside it',
  },
} as const satisfies Record<ScreenPlatform, { home: string; form: string }>;
