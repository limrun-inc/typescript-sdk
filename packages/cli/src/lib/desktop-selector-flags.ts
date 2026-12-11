import type { Ios } from '@limrun/api';
import { Flags } from '@oclif/core';
import type { DesktopPlatform } from './desktop-platform';

/** What each selector key reads on each platform, for the flags' help. */
const keyHelp = {
  macos: {
    uniqueId: 'Match by `AXUniqueId` (accessibilityIdentifier) using an exact match.',
    label: 'Match by `AXLabel` using an exact match.',
    type: 'Match by element type, the role without its AX prefix, such as `Button` or `TextField`.',
  },
  windows: {
    uniqueId: "Match by `AXUniqueId`, the element's AutomationId, using an exact match.",
    label: "Match by `AXLabel`, the element's Name, using an exact match.",
    type: 'Match by control type, such as `Button` or `Edit`.',
  },
} as const;

/** The accessibility selector flags of a desktop platform's element commands, named as on iOS. */
export function desktopSelectorFlags(platform: DesktopPlatform) {
  const help = keyHelp[platform];
  return {
    'ax-unique-id': Flags.string({ description: help.uniqueId }),
    'ax-label': Flags.string({ description: help.label }),
    'ax-label-contains': Flags.string({
      description: 'Match by `AXLabelContains` using a case-insensitive contains query.',
    }),
    type: Flags.string({ description: help.type }),
    title: Flags.string({ description: 'Match by title using an exact match.' }),
    'title-contains': Flags.string({
      description: 'Match by `titleContains` using a case-insensitive contains query.',
    }),
    'ax-value': Flags.string({ description: 'Match by `AXValue` using an exact match.' }),
  };
}

export const selectorFlagNames = Object.keys(desktopSelectorFlags('macos'));

/** The selector the given flags describe; empty when none was given. */
export function selectorFromFlags(flags: {
  'ax-unique-id'?: string;
  'ax-label'?: string;
  'ax-label-contains'?: string;
  type?: string;
  title?: string;
  'title-contains'?: string;
  'ax-value'?: string;
}): Ios.AccessibilitySelector {
  const selector: Ios.AccessibilitySelector = {};
  if (flags['ax-unique-id']) selector.AXUniqueId = flags['ax-unique-id'];
  if (flags['ax-label']) selector.AXLabel = flags['ax-label'];
  if (flags['ax-label-contains']) selector.AXLabelContains = flags['ax-label-contains'];
  if (flags.type) selector.type = flags.type;
  if (flags.title) selector.title = flags.title;
  if (flags['title-contains']) selector.titleContains = flags['title-contains'];
  if (flags['ax-value']) selector.AXValue = flags['ax-value'];
  return selector;
}

export const missingSelectorMessage =
  'Provide at least one selector flag such as --ax-label, --ax-unique-id, --type, or --title.';
