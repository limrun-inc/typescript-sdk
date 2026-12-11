import {
  TAP_ELEMENT_TIMEOUT_MS,
  type AccessibilityPoint,
  type AccessibilitySelector,
  type ElementTreeFrame,
} from '../ios-client';
import { type SignalingMessage } from '../internal/signaling-transport';
import { type DesktopSend } from './desktop-client-shared';

/** Options of a desktop client's `elementTree` and its variants. */
export interface DesktopElementTreeOptions {
  /** Skip branches whose nonempty frames fall outside the display. Full-tree reads only. Defaults to false. */
  visibleOnly?: boolean;
  /**
   * Wait up to this many milliseconds, at most 30000, for the screen to settle before answering:
   * until two reads in a row match and the screen stops animating. The read's `idle` says whether
   * it settled in time.
   */
  waitForIdleTimeoutMs?: number;
}

/** An element tree together with what the instance reports about the screen around it. */
export interface DesktopElementTreeRead<Node> {
  tree: Node[];
  /** Whether the screen settled in time. Present only when `waitForIdleTimeoutMs` was set. */
  idle?: boolean;
}

/** Where typed text would go. */
export interface DesktopFocusedElement<Node> {
  /** The element with keyboard focus, without its children, or `null` when none has it. */
  element: Node | null;
}

/**
 * How a desktop client's `tapElement` activates the matched element. `click` (the default) scrolls
 * the element into view when it can and clicks its center with the mouse; `ax` presses it through
 * the accessibility API without moving the mouse.
 */
export type DesktopTapElementActivation = 'click' | 'ax';

export interface DesktopTapElementOptions {
  activate?: DesktopTapElementActivation;
  /** Timeout in milliseconds, default 90 seconds, as on iOS: scrolling into view can take long. */
  timeoutMs?: number;
}

export interface DesktopTapElementResult {
  elementLabel?: string;
  elementType?: string;
  /** The activation that ran. */
  method?: DesktopTapElementActivation;
}

/** The element an increment, decrement or value change went to. */
export interface DesktopElementResult {
  elementLabel?: string;
}

/** What an accessibility action or attribute change went to. */
export interface DesktopAxResult<Node> {
  /** The element acted on, without its children, as the instance read it afterwards. */
  element?: Node;
}

/** A run of text in an element's value, in UTF-16 code units as JavaScript strings count them. */
export interface DesktopAxTextRange {
  location: number;
  length: number;
  /**
   * Where the text is drawn, in pixels of `screenshot()`, when the app reports it. Set by
   * `axFindText`; `axSelectText` ignores it.
   */
  frame?: ElementTreeFrame;
}

export interface DesktopAxFindTextOptions {
  /** The element whose text to search. Defaults to the focused element. */
  selector?: AccessibilitySelector;
  /** Match regardless of case. Defaults to false. */
  ignoreCase?: boolean;
}

/** A window's position and size, in pixels of `screenshot()`, from the top-left corner. */
export interface DesktopAxFrame {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DesktopAxMenuOptions {
  /** The running app whose menu bar to use. Defaults to the app in front. */
  bundleId?: string;
}

export interface DesktopAxListMenuItemsOptions extends DesktopAxMenuOptions {
  /** Titles of the menu to list, such as `['File']`. Defaults to the whole menu bar. */
  path?: string[];
}

/** The menu item a desktop client's `axSelectMenuItem` pressed. */
export interface DesktopAxMenuSelection {
  /** The titles as they matched, such as `['File', 'Export as PDF…']`. */
  path: string[];
  /** The item's keyboard shortcut, when it has one. */
  shortcut?: string;
}

/** One item of a menu bar. Separators are left out. */
export interface DesktopAxMenuItem {
  title: string;
  enabled: boolean;
  /** Present only when true: a toggle item showing a checkmark. */
  checked?: boolean;
  /** The item's keyboard shortcut, when it has one. */
  shortcut?: string;
  /** The items of the item's submenu; empty when it has none. */
  children: DesktopAxMenuItem[];
}

export interface DesktopAxWaitOptions {
  /** Wait until no element matches, instead of until one does. Defaults to false. */
  gone?: boolean;
  /** How long the instance waits, in milliseconds, from 0 to 60000. Defaults to 10000. */
  timeoutMs?: number;
}

/**
 * The element commands macOS and Windows instances answer alike, over one set of signaling
 * messages. `Node` is the platform's element tree node, `Action` the actions `axAction` takes, and
 * `WindowState` the states `axSetWindowState` takes. Each client documents them for its platform.
 */
export interface DesktopAccessibility<Node, Action extends string, WindowState extends string> {
  elementTree(point?: AccessibilityPoint, options?: DesktopElementTreeOptions): Promise<Node[]>;
  elementTreeRaw(point?: AccessibilityPoint, options?: DesktopElementTreeOptions): Promise<string>;
  readElementTree(
    point?: AccessibilityPoint,
    options?: DesktopElementTreeOptions,
  ): Promise<DesktopElementTreeRead<Node>>;
  focusedElement(): Promise<DesktopFocusedElement<Node>>;
  tapElement(
    selector: AccessibilitySelector,
    options?: DesktopTapElementOptions,
  ): Promise<DesktopTapElementResult>;
  incrementElement(selector: AccessibilitySelector): Promise<DesktopElementResult>;
  decrementElement(selector: AccessibilitySelector): Promise<DesktopElementResult>;
  setElementValue(text: string, selector?: AccessibilitySelector): Promise<DesktopElementResult>;
  axAction(selector: AccessibilitySelector, action: Action): Promise<DesktopAxResult<Node>>;
  axPress(selector: AccessibilitySelector): Promise<DesktopAxResult<Node>>;
  axIncrement(selector: AccessibilitySelector): Promise<DesktopAxResult<Node>>;
  axDecrement(selector: AccessibilitySelector): Promise<DesktopAxResult<Node>>;
  axRaise(selector: AccessibilitySelector): Promise<DesktopAxResult<Node>>;
  axShowMenu(selector: AccessibilitySelector): Promise<DesktopAxResult<Node>>;
  axScrollToVisible(selector: AccessibilitySelector): Promise<DesktopAxResult<Node>>;
  axFocus(selector: AccessibilitySelector): Promise<DesktopAxResult<Node>>;
  axSelect(selector: AccessibilitySelector, selected?: boolean): Promise<DesktopAxResult<Node>>;
  axExpand(selector: AccessibilitySelector): Promise<DesktopAxResult<Node>>;
  axCollapse(selector: AccessibilitySelector): Promise<DesktopAxResult<Node>>;
  axSelectText(range: DesktopAxTextRange, selector?: AccessibilitySelector): Promise<DesktopAxResult<Node>>;
  axReplaceText(text: string, selector?: AccessibilitySelector): Promise<DesktopAxResult<Node>>;
  axSetFrame(selector: AccessibilitySelector, frame: DesktopAxFrame): Promise<DesktopAxResult<Node>>;
  axSetWindowState(selector: AccessibilitySelector, state: WindowState): Promise<DesktopAxResult<Node>>;
  axFindText(text: string, options?: DesktopAxFindTextOptions): Promise<DesktopAxTextRange[]>;
  axSelectMenuItem(path: string[], options?: DesktopAxMenuOptions): Promise<DesktopAxMenuSelection>;
  axListMenuItems(options?: DesktopAxListMenuItemsOptions): Promise<DesktopAxMenuItem[]>;
  axWaitForElement(selector: AccessibilitySelector, options?: DesktopAxWaitOptions): Promise<Node | null>;
}

const elementTreeTimeoutMs = 30_000;
const axPerformTimeoutMs = 30_000;
const axWaitTimeoutMs = 10_000;

/**
 * Builds the element commands over a client's `send`. `sendAxAction` sends any other axPerform
 * action that takes a selector and answers an element, for a platform's own actions.
 */
export function desktopAccessibility<Node, Action extends string, WindowState extends string>(
  send: DesktopSend,
): {
  methods: DesktopAccessibility<Node, Action, WindowState>;
  sendAxAction: (action: string, params: Record<string, unknown>) => Promise<DesktopAxResult<Node>>;
} {
  const readTree = <T>(
    point: AccessibilityPoint | undefined,
    options: DesktopElementTreeOptions = {},
    transform: (message: SignalingMessage) => T,
  ): Promise<T> =>
    send(
      'elementTree',
      {
        ...(point && { point: { x: point.x, y: point.y } }),
        ...(options.visibleOnly !== undefined && { visibleOnly: options.visibleOnly }),
        ...(options.waitForIdleTimeoutMs !== undefined && {
          waitForIdleTimeoutMs: options.waitForIdleTimeoutMs,
        }),
      },
      transform,
      // An idle wait runs on the instance before it answers, so the request waits for it too.
      elementTreeTimeoutMs + (options.waitForIdleTimeoutMs ?? 0),
    );
  const parseTree = (msg: SignalingMessage): Node[] =>
    JSON.parse((msg['json'] as string | undefined) || '[]');
  const elementResult = (msg: SignalingMessage): DesktopElementResult =>
    msg['elementLabel'] !== undefined ? { elementLabel: msg['elementLabel'] } : {};

  // Every ax* method goes over the one axPerform message.
  const sendAxPerform = <T>(
    action: string,
    params: Record<string, unknown>,
    transform: (message: SignalingMessage) => T,
    timeoutMs = axPerformTimeoutMs,
  ): Promise<T> => send('axPerform', { action, ...params }, transform, timeoutMs);
  const sendAxAction = (action: string, params: Record<string, unknown>) =>
    sendAxPerform(
      action,
      params,
      (msg): DesktopAxResult<Node> => (msg['element'] ? { element: msg['element'] } : {}),
    );

  const methods: DesktopAccessibility<Node, Action, WindowState> = {
    elementTree(point, options) {
      return readTree(point, options, parseTree);
    },

    elementTreeRaw(point, options) {
      return readTree(point, options, (msg) => (msg['json'] as string | undefined) ?? '');
    },

    readElementTree(point, options) {
      return readTree(point, options, (msg): DesktopElementTreeRead<Node> => {
        const read: DesktopElementTreeRead<Node> = { tree: parseTree(msg) };
        if (msg['idle'] !== undefined) read.idle = msg['idle'];
        return read;
      });
    },

    focusedElement() {
      return send(
        'focusedElement',
        {},
        (msg): DesktopFocusedElement<Node> => ({
          element: msg['json'] ? (JSON.parse(msg['json']) as Node) : null,
        }),
      );
    },

    tapElement(selector, options) {
      return send(
        'tapElement',
        { selector, ...(options?.activate && { activate: options.activate }) },
        (msg): DesktopTapElementResult => ({
          ...(msg['elementLabel'] !== undefined && { elementLabel: msg['elementLabel'] }),
          ...(msg['elementType'] !== undefined && { elementType: msg['elementType'] }),
          ...(msg['method'] !== undefined && { method: msg['method'] }),
        }),
        options?.timeoutMs ?? TAP_ELEMENT_TIMEOUT_MS,
      );
    },

    incrementElement(selector) {
      return send('incrementElement', { selector }, elementResult);
    },

    decrementElement(selector) {
      return send('decrementElement', { selector }, elementResult);
    },

    setElementValue(text, selector) {
      // Without a selector the instance targets the focused element.
      return send('setElementValue', { text, ...(selector && { selector }) }, elementResult);
    },

    axAction(selector, action) {
      return sendAxAction(action, { selector });
    },
    axPress: (selector) => sendAxAction('press', { selector }),
    axIncrement: (selector) => sendAxAction('increment', { selector }),
    axDecrement: (selector) => sendAxAction('decrement', { selector }),
    axRaise: (selector) => sendAxAction('raise', { selector }),
    axShowMenu: (selector) => sendAxAction('showMenu', { selector }),
    axScrollToVisible: (selector) => sendAxAction('scrollToVisible', { selector }),

    axFocus(selector) {
      return sendAxAction('focus', { selector });
    },

    axSelect(selector, selected) {
      return sendAxAction('select', { selector, ...(selected !== undefined && { selected }) });
    },

    axExpand(selector) {
      return sendAxAction('expand', { selector });
    },

    axCollapse(selector) {
      return sendAxAction('collapse', { selector });
    },

    axSelectText(range, selector) {
      // Without a selector the instance targets the focused element.
      return sendAxAction('selectText', {
        ...(selector && { selector }),
        location: range.location,
        length: range.length,
      });
    },

    axReplaceText(text, selector) {
      return sendAxAction('replaceText', { ...(selector && { selector }), text });
    },

    axSetFrame(selector, frame) {
      const { x, y, width, height } = frame;
      return sendAxAction('setFrame', { selector, frame: { x, y, width, height } });
    },

    axSetWindowState(selector, state) {
      return sendAxAction('setWindowState', { selector, state });
    },

    axFindText(text, options) {
      return sendAxPerform(
        'findText',
        {
          ...(options?.selector && { selector: options.selector }),
          text,
          ...(options?.ignoreCase !== undefined && { ignoreCase: options.ignoreCase }),
        },
        (msg) => (msg['ranges'] as DesktopAxTextRange[] | undefined) ?? [],
      );
    },

    axSelectMenuItem(path, options) {
      return sendAxPerform(
        'selectMenuItem',
        { path, ...(options?.bundleId && { bundleId: options.bundleId }) },
        (msg): DesktopAxMenuSelection => ({
          path: (msg['path'] as string[] | undefined) ?? path,
          ...(msg['shortcut'] && { shortcut: msg['shortcut'] }),
        }),
      );
    },

    axListMenuItems(options) {
      return sendAxPerform(
        'listMenuItems',
        {
          ...(options?.path && { path: options.path }),
          ...(options?.bundleId && { bundleId: options.bundleId }),
        },
        (msg) => (msg['menu'] as DesktopAxMenuItem[] | undefined) ?? [],
      );
    },

    axWaitForElement(selector, options) {
      const timeoutMs = options?.timeoutMs ?? axWaitTimeoutMs;
      return sendAxPerform(
        'waitForElement',
        { selector, ...(options?.gone && { gone: true }), timeoutMs },
        (msg) => (msg['element'] as Node | null | undefined) ?? null,
        // The instance waits before it answers, so the request waits for it too.
        axPerformTimeoutMs + timeoutMs,
      );
    },
  };
  return { methods, sendAxAction };
}
