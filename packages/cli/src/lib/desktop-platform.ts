import { Flags } from '@oclif/core';

/** The virtual machine platforms whose commands share an implementation. */
export type DesktopPlatform = 'macos' | 'windows';

/** How messages name each desktop platform. */
export const desktopLabels = { macos: 'macOS', windows: 'Windows' } as const satisfies Record<
  DesktopPlatform,
  string
>;

/** The --id flag of a desktop platform's commands. */
export function desktopIdFlag(platform: DesktopPlatform) {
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
} as const satisfies Record<DesktopPlatform, { home: string; form: string }>;
