import { expect, it } from 'vitest';
import { typedTextFor } from './typed-text';

function press(init: KeyboardEventInit & { key: string; code: string }) {
  return typedTextFor(new KeyboardEvent('keydown', init));
}

it('keeps a key by position when the US layout types the same character', () => {
  expect(press({ key: 'a', code: 'KeyA' })).toBeNull();
  expect(press({ key: 'A', code: 'KeyA', shiftKey: true })).toBeNull();
  expect(press({ key: 'A', code: 'KeyA', modifierCapsLock: true })).toBeNull();
  expect(press({ key: 'a', code: 'KeyA', shiftKey: true, modifierCapsLock: true })).toBeNull();
  expect(press({ key: '@', code: 'Digit2', shiftKey: true })).toBeNull();
  expect(press({ key: ' ', code: 'Space' })).toBeNull();
  expect(press({ key: '5', code: 'Numpad5' })).toBeNull();
});

it('sends the character a Turkish layout types where the US layout differs', () => {
  expect(press({ key: 'ş', code: 'Semicolon' })).toBe('ş');
  expect(press({ key: 'i', code: 'Quote' })).toBe('i');
  expect(press({ key: 'ı', code: 'KeyI' })).toBe('ı');
  expect(press({ key: 'İ', code: 'Quote', shiftKey: true })).toBe('İ');
});

it('treats AltGr and Option as typing, and Ctrl and Cmd as shortcuts', () => {
  // AltGr reports Ctrl and Alt on Windows.
  expect(press({ key: '@', code: 'KeyQ', ctrlKey: true, altKey: true, modifierAltGraph: true })).toBe('@');
  expect(press({ key: '@', code: 'KeyQ', altKey: true })).toBe('@');
  expect(press({ key: 'c', code: 'KeyC', ctrlKey: true })).toBeNull();
  expect(press({ key: 'ç', code: 'Period', ctrlKey: true })).toBeNull();
  expect(press({ key: 'v', code: 'KeyV', metaKey: true })).toBeNull();
});

it('leaves named keys, dead keys and composition to the key path', () => {
  expect(press({ key: 'Enter', code: 'Enter' })).toBeNull();
  expect(press({ key: 'Dead', code: 'BracketLeft' })).toBeNull();
  expect(press({ key: 'あ', code: 'KeyA', isComposing: true })).toBeNull();
});

it('sends a character from a key position the US layout lacks', () => {
  expect(press({ key: '<', code: 'IntlBackslash' })).toBe('<');
  expect(press({ key: '😀', code: '' })).toBe('😀');
});
