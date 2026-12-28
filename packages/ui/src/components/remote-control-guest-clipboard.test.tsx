import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { RemoteControl } from './remote-control';
import { CONTROL_MSG_TYPE, MAC_INPUT_ACTION } from '../core/constants';
import type { DeviceStreamOptions, DeviceStreamState } from '../core/stream-options';

const { createDeviceStream, sendControl } = vi.hoisted(() => {
  const sendControl = vi.fn();
  return {
    sendControl,
    createDeviceStream: vi.fn((_options: DeviceStreamOptions) => ({
      attachVideo: vi.fn(),
      attachAudio: vi.fn(),
      start: vi.fn(),
      dispose: vi.fn(),
      updateOptions: vi.fn(),
      bumpActivity: vi.fn(),
      getState: () => ({ connection: 'connected', controlReady: true, videoReady: true }),
      sendControl,
    })),
  };
});
vi.mock('../core/device-stream', () => ({ createDeviceStream }));

// What a browser's clipboard was asked to hold: plain writes, and the promises that key presses
// started a write with.
let written: string[];
let started: Promise<Blob>[];
let refuse: boolean;
let clipboard: object;
// Safari's navigator.vendor, which every browser on iOS shares. Chrome's is "Google Inc." and
// Firefox's is empty.
const WEBKIT = 'Apple Computer, Inc.';

function stubBrowser(vendor: string, clipboard: object | undefined) {
  vi.stubGlobal('navigator', { userAgent: navigator.userAgent, vendor, clipboard });
}

beforeEach(() => {
  written = [];
  started = [];
  refuse = false;
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal(
    'ClipboardItem',
    class {
      constructor(readonly data: Record<string, Promise<Blob>>) {}
    },
  );
  clipboard = {
    writeText: async (text: string) => {
      if (refuse) throw new DOMException('denied', 'NotAllowedError');
      written.push(text);
    },
    // Like a browser, the write ends when the promised text does, and fails when that fails.
    write: (items: { data: Record<string, Promise<Blob>> }[]) => {
      const text = items[0]!.data['text/plain']!;
      started.push(text);
      return text.then(() => {});
    },
  };
  stubBrowser(WEBKIT, clipboard);
});

afterEach(() => {
  sendControl.mockClear();
  createDeviceStream.mockClear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function renderChrome() {
  return renderInstance('chrome');
}

async function renderInstance(kind: string) {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  await act(async () =>
    root.render(<RemoteControl url={`wss://example.com/v1/${kind}_eu_test/endpointWebSocket`} token="t" />),
  );
  const video = host.querySelector('video')!;
  await act(async () => video.focus());
  return {
    video,
    // The guest reports what it copied.
    guestCopies: (text: string) => createDeviceStream.mock.lastCall![0].onClipboardChange!(text),
    unmount: async () => {
      await act(async () => root.unmount());
      host.remove();
    },
  };
}

const blobText = (blob: Blob) =>
  new Promise<string>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.readAsText(blob);
  });

it("puts the text a guest copied on the viewer's clipboard", async () => {
  const { guestCopies, unmount } = await renderChrome();
  try {
    guestCopies('héllo\n✓');
    await vi.waitFor(() => expect(written).toEqual(['héllo\n✓']));
    expect(started).toEqual([]);
  } finally {
    await unmount();
  }
});

it.each([
  ['refuses the text', () => (refuse = true)],
  ['has no clipboard, as outside a secure context', () => stubBrowser(WEBKIT, undefined)],
])('keeps the stream going when the browser %s', async (_name, breakClipboard) => {
  const { video, guestCopies, unmount } = await renderChrome();
  try {
    breakClipboard();
    expect(() => guestCopies('refused')).not.toThrow();
    // A copy key press with no clipboard to write must not throw either, and still reaches the guest.
    await act(async () => {
      video.dispatchEvent(
        new KeyboardEvent('keydown', { code: 'KeyC', key: 'c', ctrlKey: true, bubbles: true }),
      );
    });
    // An unhandled rejection from the refused write would fail the test run.
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(written).toEqual([]);
    const key = new DataView(sendControl.mock.lastCall![0] as ArrayBuffer);
    expect([key.getUint8(0), key.getUint8(1), key.getUint16(2, true)]).toEqual([
      CONTROL_MSG_TYPE.INJECT_MAC_KEY,
      MAC_INPUT_ACTION.DOWN,
      0x08,
    ]);
  } finally {
    await unmount();
  }
});

// WebKit accepts a clipboard write only while the key press is being handled, so the write must
// start there, before the guest's text exists.
it.each([
  ['Control-C', { code: 'KeyC', key: 'c', ctrlKey: true }, 0x08],
  ['Command-X', { code: 'KeyX', key: 'x', metaKey: true }, 0x07],
  ['Dvorak Command-C', { code: 'KeyI', key: 'c', metaKey: true }, 0x08],
])(
  'starts the clipboard write inside a %s press and fills it with what the guest copied',
  async (_name, init, keyCode) => {
    const { video, guestCopies, unmount } = await renderChrome();
    try {
      let startedInsidePress = 0;
      await act(async () => {
        video.dispatchEvent(new KeyboardEvent('keydown', { ...init, bubbles: true }));
        startedInsidePress = started.length;
      });
      expect(startedInsidePress).toBe(1);
      // The key still goes to the guest, which is what makes it copy.
      const keys = sendControl.mock.calls.map(([data]) => new DataView(data as ArrayBuffer));
      expect(keys.map((key) => [key.getUint8(1), key.getUint16(2, true)])).toContainEqual([
        MAC_INPUT_ACTION.DOWN,
        keyCode,
      ]);

      guestCopies('copied in the guest');
      expect(await blobText(await started[0]!)).toBe('copied in the guest');
      // One copy is written once.
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(written).toEqual([]);
      expect(started).toHaveLength(1);
    } finally {
      await unmount();
    }
  },
);

it("leaves the viewer's clipboard alone when a copy key press copies nothing", async () => {
  const { video, guestCopies, unmount } = await renderChrome();
  try {
    vi.useFakeTimers();
    await act(async () => {
      video.dispatchEvent(
        new KeyboardEvent('keydown', { code: 'KeyC', key: 'c', ctrlKey: true, bubbles: true }),
      );
      // A held key repeats; it must not start a second write.
      video.dispatchEvent(
        new KeyboardEvent('keydown', { code: 'KeyC', key: 'c', ctrlKey: true, repeat: true, bubbles: true }),
      );
    });
    expect(started).toHaveLength(1);
    const outcome = started[0]!.then(
      () => 'written',
      () => 'dropped',
    );
    await vi.advanceTimersByTimeAsync(5000);
    expect(await outcome).toBe('dropped');

    // A later copy, as from the guest's context menu, has no key press to ride on.
    guestCopies('from the menu');
    await vi.advanceTimersByTimeAsync(0);
    expect(written).toEqual(['from the menu']);
  } finally {
    await unmount();
  }
});

it('drops a pending clipboard write when its stream goes away', async () => {
  const { video, unmount } = await renderChrome();
  // The wait for the guest's text never runs out here, so only the stream's end can drop the write.
  vi.useFakeTimers();
  await act(async () => {
    video.dispatchEvent(
      new KeyboardEvent('keydown', { code: 'KeyC', key: 'c', ctrlKey: true, bubbles: true }),
    );
  });
  let dropped = false;
  started[0]!.catch(() => (dropped = true));
  await unmount();
  await vi.advanceTimersByTimeAsync(0);
  expect(dropped).toBe(true);
});

// Chrome and Firefox take the write when the text arrives, so a key press there starts none. A
// press that copies nothing then never touches the viewer's clipboard.
it.each([
  ['Chrome', 'Google Inc.'],
  ['Firefox', ''],
])('writes on arrival in %s, with no write started by the copy key press', async (_name, vendor) => {
  stubBrowser(vendor, clipboard);
  const { video, guestCopies, unmount } = await renderChrome();
  try {
    await act(async () => {
      video.dispatchEvent(
        new KeyboardEvent('keydown', { code: 'KeyC', key: 'c', ctrlKey: true, bubbles: true }),
      );
    });
    expect(started).toEqual([]);
    guestCopies('copied in the guest');
    await vi.waitFor(() => expect(written).toEqual(['copied in the guest']));
  } finally {
    await unmount();
  }
});

// Only a Chrome instance reports its clipboard, so a copy key press on another kind would wait
// for text that never comes. Text that does come from any kind is still written.
it('starts no clipboard write for an instance kind that does not report its clipboard', async () => {
  const { video, guestCopies, unmount } = await renderInstance('macos');
  try {
    await act(async () => {
      video.dispatchEvent(
        new KeyboardEvent('keydown', { code: 'KeyC', key: 'c', metaKey: true, bubbles: true }),
      );
    });
    expect(started).toEqual([]);
    guestCopies('from a guest that learned to report');
    await vi.waitFor(() => expect(written).toEqual(['from a guest that learned to report']));
  } finally {
    await unmount();
  }
});

it.each([
  ['chrome', 0],
  // A macOS guest does not report its copies, so it may have one.
  ['macos', 1],
])('pastes for a clipboard without text only what a %s guest copied itself', async (kind, pastes) => {
  let text = 'pasted before';
  stubBrowser(WEBKIT, { ...clipboard, readText: async () => text });
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  const { video, guestCopies, unmount } = await renderInstance(kind);
  // How many times V went down in the guest.
  const paste = async () => {
    sendControl.mockClear();
    await act(async () => {
      video.dispatchEvent(
        new KeyboardEvent('keydown', { code: 'KeyV', key: 'v', metaKey: true, bubbles: true }),
      );
    });
    return sendControl.mock.calls
      .map(([data]) => new DataView(data as ArrayBuffer))
      .filter((view) => view.getUint8(0) === CONTROL_MSG_TYPE.INJECT_MAC_KEY)
      .filter((view) => view.getUint8(1) === MAC_INPUT_ACTION.DOWN && view.getUint16(2, true) === 0x09)
      .length;
  };
  try {
    expect(await paste()).toBe(1);
    // The viewer copied an image since, so the guest still has the text pasted before.
    text = '';
    expect(await paste()).toBe(pastes);
    guestCopies('copied in the guest');
    expect(await paste()).toBe(1);
  } finally {
    await unmount();
    vi.restoreAllMocks();
  }
});

it("gives the viewer's pointer the guest's shape for as long as there is a stream", async () => {
  const { video, unmount } = await renderChrome();
  try {
    const { onCursorChange, onStateChange } = createDeviceStream.mock.lastCall![0];
    const stream = (connection: string, videoReady: boolean) =>
      act(async () => onStateChange!({ connection, videoReady } as DeviceStreamState));
    await stream('connected', true);
    await act(async () => onCursorChange!('none'));
    expect(video.style.cursor).toBe('none');
    await stream('reconnecting', false);
    expect(video.style.cursor).toBe('');
  } finally {
    await unmount();
  }
});
