import React, { act, createRef } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { RemoteControl, type RemoteControlHandle } from './remote-control';
import { ANDROID_KEYS, CONTROL_MSG_TYPE } from '../core/constants';

const { createDeviceStream, sendControl, sendText } = vi.hoisted(() => {
  const sendControl = vi.fn();
  const sendText = vi.fn();
  return {
    sendControl,
    sendText,
    createDeviceStream: vi.fn(() => ({
      attachVideo: vi.fn(),
      attachAudio: vi.fn(),
      start: vi.fn(),
      dispose: vi.fn(),
      updateOptions: vi.fn(),
      bumpActivity: vi.fn(),
      pressButton: vi.fn(),
      getState: () => ({ connection: 'connected', controlReady: true, videoReady: true }),
      sendControl,
      sendText,
    })),
  };
});
vi.mock('../core/device-stream', () => ({ createDeviceStream }));

afterEach(() => {
  sendControl.mockClear();
  sendText.mockClear();
  vi.unstubAllGlobals();
});

// Each control message as "text:<characters>" or "<down|up>:<Android keycode>".
function sent() {
  return sendControl.mock.calls.map(([data]) => {
    const view = new DataView(data as ArrayBuffer);
    if (view.getUint8(0) === CONTROL_MSG_TYPE.INJECT_TEXT) {
      return `text:${new TextDecoder().decode(new Uint8Array(data as ArrayBuffer, 5))}`;
    }
    return `${view.getUint8(1) === ANDROID_KEYS.ACTION_DOWN ? 'down' : 'up'}:${view.getInt32(2, true)}`;
  });
}

async function renderIOS() {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const handle = createRef<RemoteControlHandle>();
  await act(async () =>
    root.render(
      <RemoteControl ref={handle} url="wss://example.com/v1/ios_eu_test/endpointWebSocket" token="t" />,
    ),
  );
  const video = host.querySelector('video')!;
  await act(async () => video.focus());
  const key = async (type: 'keydown' | 'keyup', init: KeyboardEventInit) =>
    act(async () => {
      video.dispatchEvent(new KeyboardEvent(type, { bubbles: true, ...init }));
    });
  const cleanup = async () => {
    await act(async () => root.unmount());
    host.remove();
  };
  return { handle, key, cleanup };
}

it('sends a key as text when the layout types a character the US layout does not', async () => {
  const { key, cleanup } = await renderIOS();
  try {
    // Turkish: ş sits on the US semicolon key.
    await key('keydown', { key: 'ş', code: 'Semicolon' });
    await key('keyup', { key: 'ş', code: 'Semicolon' });
    // The same position on a US layout still goes by key.
    await key('keydown', { key: ';', code: 'Semicolon' });
    await key('keyup', { key: ';', code: 'Semicolon' });
    expect(sent()).toEqual([
      'text:ş',
      `down:${ANDROID_KEYS.KEYCODE_SEMICOLON}`,
      `up:${ANDROID_KEYS.KEYCODE_SEMICOLON}`,
    ]);
  } finally {
    await cleanup();
  }
});

it('releases AltGr on the device before the character it types', async () => {
  const { key, cleanup } = await renderIOS();
  try {
    await key('keydown', { key: '@', code: 'KeyQ', ctrlKey: true, altKey: true, modifierAltGraph: true });
    expect(sent()).toEqual([
      `up:${ANDROID_KEYS.KEYCODE_CTRL_LEFT}`,
      `up:${ANDROID_KEYS.KEYCODE_CTRL_RIGHT}`,
      `up:${ANDROID_KEYS.KEYCODE_ALT_LEFT}`,
      `up:${ANDROID_KEYS.KEYCODE_ALT_RIGHT}`,
      'text:@',
    ]);
  } finally {
    await cleanup();
  }
});

it('releases Alt before a character typed with a Linux AltGr, which reports only AltGraph', async () => {
  const { key, cleanup } = await renderIOS();
  try {
    await key('keydown', { key: 'AltGraph', code: 'AltRight', modifierAltGraph: true });
    await key('keydown', { key: '@', code: 'KeyQ', modifierAltGraph: true });
    expect(sent()).toEqual([
      `down:${ANDROID_KEYS.KEYCODE_ALT_RIGHT}`,
      `up:${ANDROID_KEYS.KEYCODE_ALT_LEFT}`,
      `up:${ANDROID_KEYS.KEYCODE_ALT_RIGHT}`,
      'text:@',
    ]);
  } finally {
    await cleanup();
  }
});

it('releases Shift before a shifted character it types, and shifts the next key again', async () => {
  const { key, cleanup } = await renderIOS();
  try {
    // Turkish Q: Shift+2 types ', which the device types on an unshifted key.
    await key('keydown', { key: 'Shift', code: 'ShiftLeft', shiftKey: true });
    await key('keydown', { key: "'", code: 'Digit2', shiftKey: true });
    await key('keyup', { key: "'", code: 'Digit2', shiftKey: true });
    await key('keydown', { key: 'A', code: 'KeyA', shiftKey: true });
    const messages = sent();
    expect(messages.slice(1, 4)).toEqual([
      `up:${ANDROID_KEYS.KEYCODE_SHIFT_LEFT}`,
      `up:${ANDROID_KEYS.KEYCODE_SHIFT_RIGHT}`,
      "text:'",
    ]);
    expect(messages.slice(4)).toEqual([`down:${ANDROID_KEYS.KEYCODE_A}`]);
    const [lastKey] = sendControl.mock.calls.at(-1)!;
    expect(new DataView(lastKey as ArrayBuffer).getInt32(10, true) & ANDROID_KEYS.META_SHIFT_ON).toBeTruthy();
  } finally {
    await cleanup();
  }
});

it('keeps a Ctrl shortcut on its key position', async () => {
  const { key, cleanup } = await renderIOS();
  try {
    await key('keydown', { key: 'ç', code: 'Period', ctrlKey: true });
    expect(sent()).toEqual([`down:${ANDROID_KEYS.KEYCODE_PERIOD}`]);
  } finally {
    await cleanup();
  }
});

it('enters text through the handle', async () => {
  const { handle, cleanup } = await renderIOS();
  try {
    handle.current!.sendText('şiir');
    expect(sendText).toHaveBeenCalledWith('şiir');
  } finally {
    await cleanup();
  }
});

// Real key sequences from common layouts, each with what the device must receive. A press that
// types the US character at its position goes by key; every other character goes as text.
const layouts: Array<{ name: string; presses: KeyboardEventInit[]; expected: string[] }> = [
  {
    name: 'Polish Programmer AltGr on Windows',
    presses: [{ key: 'ą', code: 'KeyA', ctrlKey: true, altKey: true, modifierAltGraph: true }],
    expected: [
      `up:${ANDROID_KEYS.KEYCODE_CTRL_LEFT}`,
      `up:${ANDROID_KEYS.KEYCODE_CTRL_RIGHT}`,
      `up:${ANDROID_KEYS.KEYCODE_ALT_LEFT}`,
      `up:${ANDROID_KEYS.KEYCODE_ALT_RIGHT}`,
      'text:ą',
    ],
  },
  {
    name: 'Polish Pro Option on macOS',
    presses: [{ key: 'ż', code: 'KeyZ', altKey: true }],
    expected: [`up:${ANDROID_KEYS.KEYCODE_ALT_LEFT}`, `up:${ANDROID_KEYS.KEYCODE_ALT_RIGHT}`, 'text:ż'],
  },
  { name: 'Polish 214 letter row', presses: [{ key: 'ł', code: 'Semicolon' }], expected: ['text:ł'] },
  { name: 'Czech number row', presses: [{ key: 'ě', code: 'Digit2' }], expected: ['text:ě'] },
  {
    name: 'German dead acute, then e',
    presses: [
      { key: 'Dead', code: 'Equal' },
      { key: 'é', code: 'KeyE' },
    ],
    expected: ['text:é'],
  },
  {
    name: 'French dead circumflex, then o',
    presses: [
      { key: 'Dead', code: 'BracketLeft' },
      { key: 'ô', code: 'KeyO' },
    ],
    expected: ['text:ô'],
  },
  {
    name: 'macOS US Option+e, then e',
    presses: [
      { key: 'Dead', code: 'KeyE', altKey: true },
      { key: 'é', code: 'KeyE' },
    ],
    expected: ['text:é'],
  },
  {
    name: 'US International dead quote, then space',
    presses: [
      { key: 'Dead', code: 'Quote' },
      { key: "'", code: 'Space' },
    ],
    expected: ["text:'"],
  },
  {
    name: 'French AZERTY letters and Shift digits',
    presses: [
      { key: 'a', code: 'KeyQ' },
      { key: '1', code: 'Digit1', shiftKey: true },
    ],
    expected: [
      'text:a',
      `up:${ANDROID_KEYS.KEYCODE_SHIFT_LEFT}`,
      `up:${ANDROID_KEYS.KEYCODE_SHIFT_RIGHT}`,
      'text:1',
    ],
  },
  {
    name: 'Russian ЙЦУКЕН',
    presses: [
      { key: 'п', code: 'KeyG' },
      { key: 'Ж', code: 'Semicolon', shiftKey: true },
    ],
    expected: [
      'text:п',
      `up:${ANDROID_KEYS.KEYCODE_SHIFT_LEFT}`,
      `up:${ANDROID_KEYS.KEYCODE_SHIFT_RIGHT}`,
      'text:Ж',
    ],
  },
  { name: 'Greek', presses: [{ key: 'λ', code: 'KeyL' }], expected: ['text:λ'] },
  { name: 'Hebrew', presses: [{ key: 'ש', code: 'KeyA' }], expected: ['text:ש'] },
  { name: 'Arabic', presses: [{ key: 'ش', code: 'KeyA' }], expected: ['text:ش'] },
  { name: 'Nordic', presses: [{ key: 'ø', code: 'Semicolon' }], expected: ['text:ø'] },
  {
    name: 'US layout stays on key positions',
    presses: [
      { key: 'a', code: 'KeyA' },
      { key: '[', code: 'BracketLeft' },
    ],
    expected: [`down:${ANDROID_KEYS.KEYCODE_A}`, `down:${ANDROID_KEYS.KEYCODE_LEFT_BRACKET}`],
  },
];

it.each(layouts)('types $name as entered', async ({ presses, expected }) => {
  const { key, cleanup } = await renderIOS();
  try {
    for (const press of presses) await key('keydown', press);
    expect(sent()).toEqual(expected);
  } finally {
    await cleanup();
  }
});
