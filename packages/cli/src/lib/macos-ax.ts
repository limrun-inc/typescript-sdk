import type { MacosAxStandardAction, MacosAxWindowState } from '@limrun/api';
import { Flags } from '@oclif/core';

/** The --id flag of the lim macos ax commands. */
export const macosIdFlag = Flags.string({
  description: 'macOS instance ID. Defaults to the last created macOS instance.',
});

/** Apple's standard Accessibility actions, as lim macos ax tree lists them in `actions`. */
export const macosAxStandardActions = [
  'press',
  'increment',
  'decrement',
  'confirm',
  'cancel',
  'raise',
  'showMenu',
  'pick',
  'scrollToVisible',
  'showAlternateUI',
  'showDefaultUI',
] as const satisfies readonly MacosAxStandardAction[];

export const macosAxWindowStates = [
  'minimized',
  'fullScreen',
  'normal',
] as const satisfies readonly MacosAxWindowState[];
