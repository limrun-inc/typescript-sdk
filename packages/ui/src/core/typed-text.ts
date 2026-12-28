// The device types by key position with a US keyboard. A key press is sent as
// text when the user's layout gives that key a different character, so a
// Turkish "ş" or an AltGr "@" arrives as typed. Every other press keeps going
// by position, which keeps held keys, shortcuts and US layouts unchanged.

/** The parts of a DOM or React keyboard event this decision reads. */
export interface TypedKeyEvent {
  key: string;
  code: string;
  shiftKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  isComposing?: boolean;
  getModifierState(key: string): boolean;
}

// What a US keyboard types for each key position: unshifted, then shifted.
const US_LAYOUT: Record<string, readonly [string, string]> = {
  Backquote: ['`', '~'],
  Digit1: ['1', '!'],
  Digit2: ['2', '@'],
  Digit3: ['3', '#'],
  Digit4: ['4', '$'],
  Digit5: ['5', '%'],
  Digit6: ['6', '^'],
  Digit7: ['7', '&'],
  Digit8: ['8', '*'],
  Digit9: ['9', '('],
  Digit0: ['0', ')'],
  Minus: ['-', '_'],
  Equal: ['=', '+'],
  BracketLeft: ['[', '{'],
  BracketRight: [']', '}'],
  Backslash: ['\\', '|'],
  Semicolon: [';', ':'],
  Quote: ["'", '"'],
  Comma: [',', '<'],
  Period: ['.', '>'],
  Slash: ['/', '?'],
  Space: [' ', ' '],
  NumpadDecimal: ['.', '.'],
  NumpadAdd: ['+', '+'],
  NumpadSubtract: ['-', '-'],
  NumpadMultiply: ['*', '*'],
  NumpadDivide: ['/', '/'],
};

function usCharacter(event: TypedKeyEvent): string | undefined {
  const letter = /^Key([A-Z])$/.exec(event.code)?.[1];
  if (letter) {
    // Caps Lock flips the case of letters only.
    const upper = event.shiftKey !== event.getModifierState('CapsLock');
    return upper ? letter : letter.toLowerCase();
  }
  const digit = /^Numpad(\d)$/.exec(event.code)?.[1];
  if (digit) return digit;
  return US_LAYOUT[event.code]?.[event.shiftKey ? 1 : 0];
}

/**
 * Returns the character to send as text for a key press, or null when the
 * press should go by key position.
 */
export function typedTextFor(event: TypedKeyEvent): string | null {
  // Named keys ("Enter", "ArrowLeft", "Dead") and input-method composition have no single character.
  if (event.isComposing || Array.from(event.key).length !== 1) return null;
  // Cmd and Ctrl make a shortcut. AltGr reports Ctrl on Windows and types a character.
  if (event.metaKey || (event.ctrlKey && !event.getModifierState('AltGraph'))) return null;
  return event.key === usCharacter(event) ? null : event.key;
}

/**
 * Returns the US keyboard's key, as an event.code, that does what this press does: the key that
 * types a shortcut's letter, and the key that a number pad stands for while Num Lock is off.
 */
export function usKeyCodeFor(event: TypedKeyEvent): string {
  if ((event.metaKey || event.ctrlKey) && /^[a-z]$/i.test(event.key)) return `Key${event.key.toUpperCase()}`;
  if (/^Numpad[\dD]/.test(event.code) && event.key.length > 1) return event.key;
  return event.code;
}
