import type {
  MacosAxStandardAction,
  MacosAxWindowState,
  WindowsAxAction,
  WindowsAxWindowState,
} from '@limrun/api';
import type { DesktopPlatform } from './desktop-platform';

/** The actions `lim <platform> ax action` takes, as the element tree lists them in `actions`. */
export const axActions = {
  // Apple's standard Accessibility actions.
  macos: [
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
  ] as const satisfies readonly MacosAxStandardAction[],
  windows: [
    'press',
    'increment',
    'decrement',
    'raise',
    'showMenu',
    'scrollToVisible',
  ] as const satisfies readonly WindowsAxAction[],
} satisfies Record<DesktopPlatform, readonly string[]>;

/** The states `lim <platform> ax window-state` takes. */
export const axWindowStates = {
  macos: ['minimized', 'fullScreen', 'normal'] as const satisfies readonly MacosAxWindowState[],
  windows: [
    'minimized',
    'maximized',
    'fullScreen',
    'normal',
  ] as const satisfies readonly WindowsAxWindowState[],
} satisfies Record<DesktopPlatform, readonly string[]>;

/** Where each platform's ax commands look for elements, for help text. */
export const axScope = {
  macos: 'the frontmost app',
  windows: 'the windows in front',
} as const satisfies Record<DesktopPlatform, string>;
