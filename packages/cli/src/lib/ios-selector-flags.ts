import type { Ios } from '@limrun/api';
import { Flags } from '@oclif/core';
import { macosSelectorFromFlags } from './macos-selector-flags';

/** The accessibility selector flags of the iOS element commands. */
export const iosSelectorFlags = {
  'ax-unique-id': Flags.string({
    description: 'Match by `AXUniqueId` (accessibilityIdentifier) using an exact match.',
  }),
  'ax-label': Flags.string({
    description: 'Match by `AXLabel` using an exact match.',
  }),
  'ax-label-contains': Flags.string({
    description: 'Match by `AXLabelContains` using a case-insensitive contains query.',
  }),
  type: Flags.string({
    description: 'Match by element type/role, such as `Button` or `TextField`.',
  }),
  title: Flags.string({
    description: 'Match by title using an exact match.',
  }),
  'title-contains': Flags.string({
    description: 'Match by `titleContains` using a case-insensitive contains query.',
  }),
  'ax-value': Flags.string({
    description: 'Match by `AXValue` using an exact match.',
  }),
};

export const iosSelectorFlagNames = Object.keys(iosSelectorFlags);

/** The selector the given flags describe; empty when none was given. The keys are the macOS ones. */
export const iosSelectorFromFlags: (
  flags: Parameters<typeof macosSelectorFromFlags>[0],
) => Ios.AccessibilitySelector = macosSelectorFromFlags;

export const missingIosSelectorMessage =
  'Provide at least one iOS selector flag such as --ax-label, --ax-unique-id, --type, or --title.';

/** The --id flag of the lim ios ax commands. */
export const iosIdFlag = Flags.string({
  description: 'iOS instance ID to target. Defaults to the last created iOS instance.',
});

/** The actions lim ios ax action performs, as the SDK's axAction takes them. */
export const iosAxStandardActions = [
  'press',
  'increment',
  'decrement',
  'cancel',
  'scrollToVisible',
] as const satisfies readonly Ios.AxStandardAction[];

export const iosAxScrollDirections = [
  'up',
  'down',
  'left',
  'right',
] as const satisfies readonly Ios.AxScrollDirection[];
