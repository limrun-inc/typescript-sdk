import type { Ios, WindowsSelector } from '@limrun/api';
import { Flags, type Interfaces } from '@oclif/core';
import type { DesktopPlatform } from './desktop-platform';

/** A selector as one of the desktop platforms takes it. */
export type DesktopSelector = Ios.AccessibilitySelector | WindowsSelector;

/**
 * Each selector flag of a platform and the selector key it sets. macOS keeps the iOS names; Windows
 * uses UI Automation's own property names, as its element tree does.
 */
const selectorKeys = {
  macos: {
    'ax-unique-id': 'AXUniqueId',
    'ax-label': 'AXLabel',
    'ax-label-contains': 'AXLabelContains',
    type: 'type',
    title: 'title',
    'title-contains': 'titleContains',
    'ax-value': 'AXValue',
  },
  windows: {
    'automation-id': 'AutomationId',
    name: 'Name',
    'name-contains': 'NameContains',
    'control-type': 'ControlType',
    'class-name': 'ClassName',
    value: 'Value',
  },
} as const satisfies Record<DesktopPlatform, Record<string, string>>;

function macosSelectorFlags() {
  return {
    'ax-unique-id': Flags.string({
      description: 'Match by `AXUniqueId` (accessibilityIdentifier) using an exact match.',
    }),
    'ax-label': Flags.string({ description: 'Match by `AXLabel` using an exact match.' }),
    'ax-label-contains': Flags.string({
      description: 'Match by `AXLabelContains` using a case-insensitive contains query.',
    }),
    type: Flags.string({
      description: 'Match by element type, the role without its AX prefix, such as `Button` or `TextField`.',
    }),
    title: Flags.string({ description: 'Match by title using an exact match.' }),
    'title-contains': Flags.string({
      description: 'Match by `titleContains` using a case-insensitive contains query.',
    }),
    'ax-value': Flags.string({ description: 'Match by `AXValue` using an exact match.' }),
  };
}

function windowsSelectorFlags() {
  return {
    'automation-id': Flags.string({
      description: 'Match by `AutomationId` using an exact match. Apps do not always keep it unique.',
    }),
    name: Flags.string({
      description: "Match by `Name` using an exact match. A window's Name is its title.",
    }),
    'name-contains': Flags.string({ description: 'Match by part of `Name`, ignoring case.' }),
    'control-type': Flags.string({
      description: 'Match by `ControlType`, such as `Button`, `Edit` or `Window`, ignoring case.',
    }),
    'class-name': Flags.string({ description: 'Match by `ClassName` using an exact match.' }),
    value: Flags.string({
      description: 'Match by `Value`, or a `RangeValue` as text such as `50`, using an exact match.',
    }),
  };
}

/**
 * The selector flags of a desktop platform's element commands. They share one type, so a command
 * built for either platform parses them alike; selectorFromFlags reads them.
 */
export function desktopSelectorFlags(
  platform: DesktopPlatform,
): Record<string, Interfaces.OptionFlag<string | undefined>> {
  return platform === 'macos' ? macosSelectorFlags() : windowsSelectorFlags();
}

/** The names of a platform's selector flags, for flags that exclude them. */
export function selectorFlagNames(platform: DesktopPlatform): string[] {
  return Object.keys(selectorKeys[platform]);
}

/** The selector the given flags describe; empty when none was given. */
export function selectorFromFlags(platform: 'macos', flags: object): Ios.AccessibilitySelector;
export function selectorFromFlags(platform: 'windows', flags: object): WindowsSelector;
export function selectorFromFlags(platform: DesktopPlatform, flags: object): DesktopSelector;
export function selectorFromFlags(platform: DesktopPlatform, flags: object): DesktopSelector {
  const values = flags as Record<string, unknown>;
  const selector: Record<string, string> = {};
  for (const [flag, key] of Object.entries(selectorKeys[platform])) {
    const value = values[flag];
    if (typeof value === 'string' && value) selector[key] = value;
  }
  return selector;
}

/** The error for a command given no selector flag. */
export function missingSelectorMessage(platform: DesktopPlatform): string {
  return platform === 'macos' ?
      'Provide at least one selector flag such as --ax-label, --ax-unique-id, --type, or --title.'
    : 'Provide at least one selector flag such as --name, --automation-id, --control-type, or --name-contains.';
}

/** The flag for each kind of selector a help example uses, on each platform. */
export const exampleFlags = {
  macos: {
    id: '--ax-unique-id',
    label: '--ax-label',
    labelContains: '--ax-label-contains',
    type: '--type',
    windowTitle: '--title',
  },
  windows: {
    id: '--automation-id',
    label: '--name',
    labelContains: '--name-contains',
    type: '--control-type',
    windowTitle: '--name-contains',
  },
} as const satisfies Record<DesktopPlatform, Record<string, string>>;
