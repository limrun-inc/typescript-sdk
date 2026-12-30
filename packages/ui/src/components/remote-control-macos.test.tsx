import React, { act } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { RemoteControl } from './remote-control';
import { CONTROL_MSG_TYPE, MAC_INPUT_ACTION } from '../core/constants';
import { macKeyCodeFor } from '../core/mac-keys';

const { createDeviceStream, sendControl } = vi.hoisted(() => {
  const sendControl = vi.fn();
  return {
    sendControl,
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
    })),
  };
});
vi.mock('../core/device-stream', () => ({ createDeviceStream }));

afterEach(() => {
  sendControl.mockClear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function macKeys() {
  return sendControl.mock.calls
    .map(([data]) => new DataView(data as ArrayBuffer))
    .filter((view) => view.getUint8(0) === CONTROL_MSG_TYPE.INJECT_MAC_KEY)
    .map((view) => [view.getUint8(1), view.getUint16(2, true)]);
}

async function renderMacOS(props: { showFrame?: boolean; animateLid?: boolean } = {}) {
  return renderInstance('wss://example.com/v1/macos_eu_test/endpointWebSocket', props);
}

async function renderInstance(url: string, props: { showFrame?: boolean; animateLid?: boolean } = {}) {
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
  await act(async () => root.render(<RemoteControl url={url} token="t" {...props} />));
  return { host, root, video: host.querySelector('video')! };
}

it('releases the keys a macOS guest holds when the stream loses focus', async () => {
  const { host, root, video } = await renderMacOS();
  try {
    await act(async () => video.focus());
    await act(async () => {
      video.dispatchEvent(new KeyboardEvent('keydown', { code: 'MetaLeft', key: 'Meta', bubbles: true }));
      video.dispatchEvent(new KeyboardEvent('keydown', { code: 'ShiftLeft', key: 'Shift', bubbles: true }));
      video.dispatchEvent(new KeyboardEvent('keyup', { code: 'ShiftLeft', key: 'Shift', bubbles: true }));
    });
    expect(macKeys()).toEqual([
      [MAC_INPUT_ACTION.DOWN, 0x37],
      [MAC_INPUT_ACTION.DOWN, 0x38],
      [MAC_INPUT_ACTION.UP, 0x38],
    ]);
    sendControl.mockClear();
    // Cmd stays down in the guest until the blur lets it go, once.
    await act(async () => video.blur());
    await act(async () => window.dispatchEvent(new Event('blur')));
    expect(macKeys()).toEqual([[MAC_INPUT_ACTION.UP, 0x37]]);
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});

function clipboardTexts() {
  return sendControl.mock.calls
    .map(([data]) => new DataView(data as ArrayBuffer))
    .filter((view) => view.getUint8(0) === CONTROL_MSG_TYPE.SET_CLIPBOARD)
    .map((view) => [view.getUint8(9), new TextDecoder().decode(new Uint8Array(view.buffer, 14))]);
}

it("puts the viewer's clipboard on a macOS guest's before its Command-V", async () => {
  vi.stubGlobal('navigator', { ...navigator, clipboard: { readText: async () => 'héllo ✓' } });
  const { host, root, video } = await renderMacOS();
  try {
    await act(async () => video.focus());
    await act(async () => {
      video.dispatchEvent(
        new KeyboardEvent('keydown', { code: 'MetaLeft', key: 'Meta', metaKey: true, bubbles: true }),
      );
    });
    sendControl.mockClear();
    await act(async () => {
      video.dispatchEvent(
        new KeyboardEvent('keydown', { code: 'KeyV', key: 'v', metaKey: true, bubbles: true }),
      );
    });
    await act(async () => {
      video.dispatchEvent(
        new KeyboardEvent('keyup', { code: 'KeyV', key: 'v', metaKey: true, bubbles: true }),
      );
    });
    // The clipboard goes first, then V under the Command the viewer holds.
    expect(sendControl.mock.calls.map(([data]) => new DataView(data as ArrayBuffer).getUint8(0))).toEqual([
      CONTROL_MSG_TYPE.SET_CLIPBOARD,
      CONTROL_MSG_TYPE.INJECT_MAC_KEY,
      CONTROL_MSG_TYPE.INJECT_MAC_KEY,
    ]);
    expect(clipboardTexts()).toEqual([[0, 'héllo ✓']]);
    expect(macKeys()).toEqual([
      [MAC_INPUT_ACTION.DOWN, 0x09],
      [MAC_INPUT_ACTION.UP, 0x09],
    ]);
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});

// A Chrome instance pastes with Control-V, and with Command-V, which it takes as Control.
it.each([
  ['Control', 'ControlLeft', 0x3b, { ctrlKey: true }],
  ['Command', 'MetaLeft', 0x37, { metaKey: true }],
])(
  "puts the viewer's clipboard on a Chrome instance's before its %s-V",
  async (_name, code, keyCode, mods) => {
    vi.stubGlobal('navigator', { ...navigator, clipboard: { readText: async () => 'héllo ✓' } });
    const { host, root, video } = await renderInstance(
      'wss://example.com/v1/chrome_eu_test/endpointWebSocket',
    );
    try {
      await act(async () => video.focus());
      await act(async () => {
        video.dispatchEvent(new KeyboardEvent('keydown', { code, key: code, ...mods, bubbles: true }));
      });
      expect(macKeys()).toEqual([[MAC_INPUT_ACTION.DOWN, keyCode]]);
      sendControl.mockClear();
      await act(async () => {
        video.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyV', key: 'v', ...mods, bubbles: true }));
      });
      await act(async () => {
        video.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyV', key: 'v', ...mods, bubbles: true }));
      });
      // The clipboard goes first, then V under the modifier the viewer holds.
      expect(sendControl.mock.calls.map(([data]) => new DataView(data as ArrayBuffer).getUint8(0))).toEqual([
        CONTROL_MSG_TYPE.SET_CLIPBOARD,
        CONTROL_MSG_TYPE.INJECT_MAC_KEY,
        CONTROL_MSG_TYPE.INJECT_MAC_KEY,
      ]);
      expect(clipboardTexts()).toEqual([[0, 'héllo ✓']]);
      expect(macKeys()).toEqual([
        [MAC_INPUT_ACTION.DOWN, 0x09],
        [MAC_INPUT_ACTION.UP, 0x09],
      ]);
    } finally {
      await act(async () => root.unmount());
      host.remove();
      vi.unstubAllGlobals();
    }
  },
);

it("pastes a macOS guest's own clipboard when the browser's is unreadable", async () => {
  vi.stubGlobal('navigator', {
    ...navigator,
    clipboard: { readText: () => Promise.reject(new DOMException('denied', 'NotAllowedError')) },
  });
  const { host, root, video } = await renderMacOS();
  try {
    await act(async () => video.focus());
    sendControl.mockClear();
    await act(async () => {
      video.dispatchEvent(
        new KeyboardEvent('keydown', { code: 'KeyV', key: 'v', metaKey: true, bubbles: true }),
      );
    });
    await act(async () => {
      video.dispatchEvent(
        new KeyboardEvent('keyup', { code: 'KeyV', key: 'v', metaKey: true, bubbles: true }),
      );
    });
    // Command never went down in the guest, so it goes down around V.
    expect(clipboardTexts()).toEqual([]);
    expect(macKeys()).toEqual([
      [MAC_INPUT_ACTION.DOWN, 0x37],
      [MAC_INPUT_ACTION.DOWN, 0x09],
      [MAC_INPUT_ACTION.UP, 0x09],
      [MAC_INPUT_ACTION.UP, 0x37],
    ]);

    // A V typed later goes out as pressed, its release included.
    sendControl.mockClear();
    await act(async () => {
      video.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyV', key: 'v', bubbles: true }));
      video.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyV', key: 'v', bubbles: true }));
    });
    expect(macKeys()).toEqual([
      [MAC_INPUT_ACTION.DOWN, 0x09],
      [MAC_INPUT_ACTION.UP, 0x09],
    ]);
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});

const CHROME_URL = 'wss://example.com/v1/chrome_eu_test/endpointWebSocket';
const MACOS_URL = 'wss://example.com/v1/macos_eu_test/endpointWebSocket';

type Key = [type: 'down' | 'up', code: string, key: string, init?: KeyboardEventInit];

// Plays the events a viewer's browser reports, and returns what the guest gets: keys as "+KeyCode"
// down and "-KeyCode" up, and text as typed.
async function play(url: string, platform: string, events: Key[]) {
  vi.spyOn(navigator, 'platform', 'get').mockReturnValue(platform);
  const { host, root, video } = await renderInstance(url);
  try {
    await act(async () => video.focus());
    sendControl.mockClear();
    for (const [type, code, key, init] of events) {
      await act(async () => {
        video.dispatchEvent(new KeyboardEvent(`key${type}`, { code, key, bubbles: true, ...init }));
      });
    }
    return sendControl.mock.calls.map(([data]) => {
      const view = new DataView(data as ArrayBuffer);
      if (view.getUint8(0) === CONTROL_MSG_TYPE.INJECT_TEXT) {
        return new TextDecoder().decode(new Uint8Array(view.buffer, 5));
      }
      if (view.getUint8(0) === CONTROL_MSG_TYPE.SET_CLIPBOARD) return 'clipboard';
      const code = ['KeyA', 'KeyV', 'KeyZ', 'MetaLeft', 'ControlLeft', 'AltLeft', 'ShiftLeft', 'ArrowLeft']
        .concat('Home', 'Numpad7')
        .find((code) => macKeyCodeFor(code) === view.getUint16(2, true));
      return `${view.getUint8(1) === MAC_INPUT_ACTION.DOWN ? '+' : '-'}${code}`;
    });
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
}

const META = { metaKey: true };
const ALT = { altKey: true };

it.each([
  ['Chrome', CHROME_URL],
  ['macOS', MACOS_URL],
])('leaves no key down in a %s guest after a shortcut typed on a Mac', async (_name, url) => {
  // The browser never reports that A went up, whether it went down before Command or after.
  expect(
    await play(url, 'MacIntel', [
      ['down', 'KeyZ', 'z'],
      ['down', 'MetaLeft', 'Meta', META],
      ['down', 'KeyA', 'a', META],
      ['up', 'MetaLeft', 'Meta'],
    ]),
  ).toEqual(['+KeyZ', '+MetaLeft', '+KeyA', '-KeyA', '-MetaLeft', '-KeyZ']);
});

it('keeps a key down through a Windows key press, whose browser reports every release', async () => {
  expect(
    await play(CHROME_URL, 'Win32', [
      ['down', 'KeyZ', 'z'],
      ['down', 'MetaLeft', 'Meta', META],
      ['down', 'KeyZ', 'z', { ...META, repeat: true }],
      ['up', 'MetaLeft', 'Meta'],
      ['up', 'KeyZ', 'z'],
    ]),
  ).toEqual(['+KeyZ', '+MetaLeft', '-MetaLeft', '-KeyZ']);
});

it('moves by word for Option with an arrow on a Mac and an iPad, and leaves Alt to other computers', async () => {
  const events: Key[] = [
    ['down', 'AltLeft', 'Alt', ALT],
    ['down', 'ArrowLeft', 'ArrowLeft', ALT],
    ['up', 'ArrowLeft', 'ArrowLeft', ALT],
    ['up', 'AltLeft', 'Alt'],
  ];
  const byWord = ['+AltLeft', '-AltLeft', '+ControlLeft', '+ArrowLeft', '-ArrowLeft', '-ControlLeft'];
  expect(await play(CHROME_URL, 'MacIntel', events)).toEqual(byWord);
  expect(await play(CHROME_URL, 'iPad', events)).toEqual(byWord);
  const asPressed = ['+AltLeft', '+ArrowLeft', '-ArrowLeft', '-AltLeft'];
  expect(await play(CHROME_URL, 'Win32', events)).toEqual(asPressed);
  expect(await play(MACOS_URL, 'MacIntel', events)).toEqual(asPressed);
});

it("types what the viewer's own keyboard types in a Chrome instance", async () => {
  expect(
    await play(CHROME_URL, 'MacIntel', [
      ['down', 'Semicolon', 'ş'],
      ['down', 'Semicolon', 'ş', { repeat: true }],
      ['up', 'Semicolon', 'ş'],
      // A dead accent, then the letter it goes on.
      ['down', 'Equal', 'Dead'],
      ['up', 'Equal', 'Dead'],
      ['down', 'KeyE', 'é'],
      ['up', 'KeyE', 'é'],
      ['down', 'KeyA', 'a'],
      ['up', 'KeyA', 'a'],
    ]),
  ).toEqual(['ş', 'ş', 'é', '+KeyA', '-KeyA']);
});

it('takes a shortcut by its letter, not by where the key is', async () => {
  // A German keyboard's Z is where a US one has Y.
  expect(await play(CHROME_URL, 'MacIntel', [['down', 'KeyY', 'z', META]])).toEqual(['+KeyZ', '-KeyZ']);
});

it("sends a number pad's key for what it does on the viewer's computer", async () => {
  expect(
    await play(CHROME_URL, 'Win32', [
      ['down', 'Numpad7', '7'],
      ['up', 'Numpad7', '7'],
      ['down', 'Numpad7', 'Home'],
      ['up', 'Numpad7', 'Home'],
    ]),
  ).toEqual(['+Numpad7', '-Numpad7', '+Home', '-Home']);
});

// The guest still has what was pasted before, which V alone would paste again.
it.each([
  // Fewer characters than 1 MiB, but three bytes each in UTF-8.
  ['text over 1 MiB', MACOS_URL, '日'.repeat(400_000), 0],
  ['text the connection refuses', CHROME_URL, 'long', 1],
])('pastes nothing for a clipboard with %s', async (_name, url, text, sends) => {
  vi.stubGlobal('navigator', {
    ...navigator,
    platform: 'MacIntel',
    clipboard: { readText: async () => text },
  });
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const { host, root, video } = await renderInstance(url);
  try {
    await act(async () => video.focus());
    sendControl.mockClear();
    sendControl.mockImplementationOnce(() => {
      throw new TypeError('message too large');
    });
    await act(async () => {
      video.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyV', key: 'v', bubbles: true, ...META }));
    });
    expect(sendControl).toHaveBeenCalledTimes(sends);
    expect(macKeys()).toEqual([]);
    expect(warn).toHaveBeenCalledOnce();
  } finally {
    sendControl.mockReset();
    await act(async () => root.unmount());
    host.remove();
  }
});

it('drops a Command-V whose clipboard arrives after the stream changed', async () => {
  let handOver: (text: string) => void = () => {};
  vi.stubGlobal('navigator', {
    ...navigator,
    clipboard: { readText: () => new Promise<string>((resolve) => (handOver = resolve)) },
  });
  const { host, root, video } = await renderMacOS();
  try {
    await act(async () => video.focus());
    await act(async () => {
      video.dispatchEvent(
        new KeyboardEvent('keydown', { code: 'KeyV', key: 'v', metaKey: true, bubbles: true }),
      );
    });
    await act(async () =>
      root.render(<RemoteControl url="wss://example.com/v1/macos_eu_other/endpointWebSocket" token="t" />),
    );
    sendControl.mockClear();
    await act(async () => handOver('for the first Mac'));
    expect(sendControl).not.toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});

it('holds a desktop-shaped placeholder while a macOS stream loads', async () => {
  const { host, root, video } = await renderMacOS();
  try {
    expect(video.classList).toContain('rc-video-loading-desktop');
    expect(video.classList).not.toContain('rc-video-loading');
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});

function stubContainerSize(width: number, height: number) {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
    return this.classList.contains('rc-container') ? width : 0;
  });
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) {
    return this.classList.contains('rc-container') ? height : 0;
  });
}

it('draws a MacBook Pro around the screen, fitted to the container', async () => {
  stubContainerSize(1114, 2000);
  const { host, root, video } = await renderMacOS();
  try {
    const macbook = host.querySelector<HTMLElement>('.rc-macbook')!;
    // The frame is 111.4 screen-hundredths wide, so a 1114 px container holds a 1000 px screen.
    expect(macbook.style.width).toBe('1114px');
    expect(video.style.width).toBe('1000px');
    expect(video.style.height).toBe('625px');
    expect(macbook.style.height).toBe('695px');
    expect(macbook.style.getPropertyValue('--rc-macbook-unit')).toBe('10px');
    expect(video.classList).not.toContain('rc-video-frameless');
  } finally {
    await act(async () => root.unmount());
    host.remove();
    vi.restoreAllMocks();
  }
});

it('streams a macOS guest frameless without showFrame', async () => {
  stubContainerSize(1114, 2000);
  const { host, root, video } = await renderMacOS({ showFrame: false });
  try {
    expect(host.querySelector('.rc-macbook')).toBeNull();
    expect(video.classList).toContain('rc-video-frameless');
  } finally {
    await act(async () => root.unmount());
    host.remove();
    vi.restoreAllMocks();
  }
});

// The lid opens only in the 3D mode, on the 3D model.
it('shows the 2D MacBook already open', async () => {
  stubContainerSize(1114, 2000);
  const { host, root, video } = await renderMacOS();
  try {
    expect(host.querySelector('canvas')).toBeNull();
    // The frame sits 22 pixels low, below the 2D and 3D switch.
    expect(host.querySelector<HTMLElement>('.rc-macbook')!.style.transform).toBe('translateY(22px)');
    expect(video.style.transform).toBe('translate(-50%, calc(-50% - -11px))');
  } finally {
    await act(async () => root.unmount());
    host.remove();
    vi.restoreAllMocks();
  }
});

it('switches the MacBook to 3D, handing the stream to it', async () => {
  stubContainerSize(1114, 2000);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  const { host, root, video } = await renderMacOS({ animateLid: false });
  try {
    const switcher = host.querySelector('[aria-label="MacBook rendering"]')!;
    const [flat, deep] = [...switcher.querySelectorAll('button')];
    expect(flat!.getAttribute('aria-pressed')).toBe('true');
    await act(async () => deep!.click());
    expect(deep!.getAttribute('aria-pressed')).toBe('true');
    // jsdom has no WebGL, so the 3D MacBook says so instead of drawing.
    await vi.waitFor(() => expect(host.querySelector('[role="alert"]')?.textContent).toContain('WebGL'));
    // The 2D frame goes once the 3D one is up, and the video only feeds the 3D screen.
    expect(host.querySelector('.rc-macbook')).toBeNull();
    expect(video.style.opacity).toBe('0');
    expect(video.style.pointerEvents).toBe('none');
    // The 3D stage takes the keyboard.
    const stage = host.querySelector<HTMLElement>('.rc-duo-stage')!;
    sendControl.mockClear();
    await act(async () => stage.focus());
    await act(async () => {
      stage.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyA', key: 'a', bubbles: true }));
      stage.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyA', key: 'a', bubbles: true }));
    });
    expect(macKeys()).toEqual([
      [MAC_INPUT_ACTION.DOWN, 0x00],
      [MAC_INPUT_ACTION.UP, 0x00],
    ]);
    await act(async () => flat!.click());
    expect(host.querySelector('.rc-macbook')).not.toBeNull();
    expect(video.style.opacity).toBe('');
  } finally {
    await act(async () => root.unmount());
    host.remove();
    vi.restoreAllMocks();
  }
});

it('sets the lid of the 3D MacBook from its slider and button', async () => {
  stubContainerSize(1114, 2000);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  const { host, root } = await renderMacOS({ animateLid: false });
  try {
    const deep = host.querySelectorAll<HTMLButtonElement>('[aria-label="MacBook rendering"] button')[1]!;
    await act(async () => deep.click());
    const slider = await vi.waitFor(() => host.querySelector<HTMLInputElement>('input[type="range"]')!);
    const output = () => host.querySelector('.rc-duo-hinge output')!.textContent;
    const toggle = () => host.querySelector<HTMLButtonElement>('.rc-duo-hinge .rc-duo-fold')!;
    expect(slider.max).toBe('135');
    expect(output()).toBe('100°');
    expect(toggle().textContent).toBe('Close');
    // React tracks the input's value, so set it the way a browser does before the input event.
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    await act(async () => {
      setValue.call(slider, '20');
      slider.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(output()).toBe('20°');
    expect(toggle().textContent).toBe('Open');
  } finally {
    await act(async () => root.unmount());
    host.remove();
    vi.restoreAllMocks();
  }
});

it('streams a macOS guest without the switch when the frame is off', async () => {
  stubContainerSize(1114, 2000);
  const { host, root } = await renderMacOS({ showFrame: false });
  try {
    expect(host.querySelector('[aria-label="MacBook rendering"]')).toBeNull();
  } finally {
    await act(async () => root.unmount());
    host.remove();
    vi.restoreAllMocks();
  }
});

// The slider can only be dragged when nothing cancels the press on it.
it('leaves presses on the 3D controls to the browser', async () => {
  stubContainerSize(1114, 2000);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  const { host, root } = await renderMacOS({ animateLid: false });
  try {
    const deep = host.querySelectorAll<HTMLButtonElement>('[aria-label="MacBook rendering"] button')[1]!;
    await act(async () => deep.click());
    const slider = await vi.waitFor(() => host.querySelector<HTMLInputElement>('input[type="range"]')!);
    const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    await act(async () => slider.dispatchEvent(press));
    expect(press.defaultPrevented).toBe(false);
  } finally {
    await act(async () => root.unmount());
    host.remove();
    vi.restoreAllMocks();
  }
});

// A 2000 × 1600 image whose opening spans the middle half of its width and from a tenth to six
// tenths of its height. The image fits the 800 pixels below the switch at 1000 × 800, so the
// opening is 500 × 400 from (250, 80).
async function renderMacbookImage(screen: {
  left: number;
  top: number;
  width: number;
  height: number;
  notch?: number;
}) {
  stubContainerSize(1000, 844);
  vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(2000);
  vi.spyOn(HTMLImageElement.prototype, 'naturalHeight', 'get').mockReturnValue(1600);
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
  const assets = { macos: { frame: 'data:image/webp;base64,', screen } };
  await act(async () =>
    root.render(
      <RemoteControl url="wss://example.com/v1/macos_eu_test/endpointWebSocket" token="t" assets={assets} />,
    ),
  );
  const image = host.querySelector<HTMLImageElement>('img.rc-macbook-image')!;
  await act(async () => image.dispatchEvent(new Event('load')));
  return { host, root, image, video: host.querySelector('video')! };
}

// The default entry's assets carry a laptop for Windows, which takes the MacBook's layout and its
// 2D and 3D switch.
it('frames a Windows guest in the laptop its assets carry, with its own 2D and 3D switch', async () => {
  stubContainerSize(1000, 2000);
  vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(2000);
  vi.spyOn(HTMLImageElement.prototype, 'naturalHeight', 'get').mockReturnValue(1600);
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
  const screen = { left: 0.25, top: 0.1, width: 0.5, height: 0.5 };
  await act(async () =>
    root.render(
      <RemoteControl
        url="wss://example.com/v1/windows_eu_test/endpointWebSocket"
        token="t"
        assets={{ windows: { frame: 'data:image/webp;base64,', screen, model: 'laptop.glb' } }}
      />,
    ),
  );
  try {
    const image = host.querySelector<HTMLImageElement>('img.rc-macbook-image')!;
    expect(image).not.toBeNull();
    await act(async () => image.dispatchEvent(new Event('load')));
    expect(host.querySelector('video')!.classList).not.toContain('rc-video-frameless');
    expect(host.querySelector('[aria-label="Laptop rendering"]')).not.toBeNull();
    expect(host.querySelector('[aria-label="MacBook rendering"]')).toBeNull();
    // The laptop sits below the switch, as the MacBook does.
    expect(image.style.transform).toBe('translateY(22px)');
    // Without a prepared model a laptop stays 2D: only the MacBook has a built-in one.
    await act(async () =>
      root.render(
        <RemoteControl
          url="wss://example.com/v1/windows_eu_test/endpointWebSocket"
          token="t"
          assets={{ windows: { frame: 'data:image/webp;base64,', screen } }}
        />,
      ),
    );
    const image2d = host.querySelector<HTMLImageElement>('img.rc-macbook-image')!;
    await act(async () => image2d.dispatchEvent(new Event('load')));
    expect(host.querySelector('[aria-label="Laptop rendering"]')).toBeNull();
    // With no switch above it, the laptop needs no room for one and sits centered.
    expect(image2d.style.transform).toBe('');
  } finally {
    await act(async () => root.unmount());
    host.remove();
    vi.restoreAllMocks();
  }
});

// The default entry's assets carry a browser window for Chrome, which takes the laptop's layout.
// With no model there is no 3D view, so no switch either.
it('frames a Chrome instance in the browser window its assets carry', async () => {
  stubContainerSize(1000, 2000);
  vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(2000);
  vi.spyOn(HTMLImageElement.prototype, 'naturalHeight', 'get').mockReturnValue(1600);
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
  const screen = { left: 0.25, top: 0.1, width: 0.5, height: 0.5 };
  const assets = { chrome: { frame: 'data:image/webp;base64,', screen } };
  const url = 'wss://example.com/v1/chrome_eu_test/endpointWebSocket';
  await act(async () => root.render(<RemoteControl url={url} token="t" assets={assets} />));
  try {
    const image = host.querySelector<HTMLImageElement>('img.rc-macbook-image')!;
    expect(image).not.toBeNull();
    await act(async () => image.dispatchEvent(new Event('load')));
    const video = host.querySelector('video')!;
    expect(video.classList).not.toContain('rc-video-frameless');
    expect(host.querySelector('[aria-label="Laptop rendering"]')).toBeNull();
    expect(host.querySelector('[aria-label="MacBook rendering"]')).toBeNull();
    // With no switch above it, the window sits centered, and the stream fills its opening.
    expect(image.style.width).toBe('1000px');
    expect(image.style.transform).toBe('');
    expect(video.style.width).toBe('500px');
    // A stale translate would move the frameless video halfway offscreen for one paint.
    await act(async () => {
      flushSync(() => root.render(<RemoteControl url={url} token="t" assets={assets} showFrame={false} />));
      expect(host.querySelector('img.rc-macbook-image')).toBeNull();
      expect(video.classList).toContain('rc-video-frameless');
      expect(video.style.transform).toBe('');
    });
  } finally {
    await act(async () => root.unmount());
    host.remove();
    vi.restoreAllMocks();
  }
});

// Only the MacBook and the laptop have a 3D view. A Chrome window shows no switch even with a model
// in its assets, and a control that showed a MacBook in 3D shows the window in 2D.
it('keeps a Chrome instance in 2D, whatever view the control showed before', async () => {
  stubContainerSize(1114, 2000);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(2000);
  vi.spyOn(HTMLImageElement.prototype, 'naturalHeight', 'get').mockReturnValue(1600);
  const { host, root } = await renderMacOS({ animateLid: false });
  try {
    const deep = host.querySelectorAll<HTMLButtonElement>('[aria-label="MacBook rendering"] button')[1]!;
    await act(async () => deep.click());
    await vi.waitFor(() => expect(host.querySelector('.rc-duo-hinge')).not.toBeNull());
    const screen = { left: 0.25, top: 0.1, width: 0.5, height: 0.5 };
    await act(async () =>
      root.render(
        <RemoteControl
          url="wss://example.com/v1/chrome_eu_test/endpointWebSocket"
          token="t"
          assets={{ chrome: { frame: 'data:image/webp;base64,', screen, model: 'browser.glb' } }}
        />,
      ),
    );
    expect(host.querySelector('[aria-label="MacBook rendering"]')).toBeNull();
    expect(host.querySelector('[aria-label="Laptop rendering"]')).toBeNull();
    expect(host.querySelector('.rc-duo-hinge')).toBeNull();
    expect(host.querySelector('img.rc-macbook-image')).not.toBeNull();
  } finally {
    await act(async () => root.unmount());
    host.remove();
    vi.restoreAllMocks();
  }
});

// Pixel offsets from the container's center in a translate(calc(-50% + x), calc(-50% + y)).
const offsets = (transform: string) => [...transform.matchAll(/([-\d.]+)px/g)].map((m) => Number(m[1]));

it('puts the stream in the screen opening of a rendered MacBook image', async () => {
  const { host, root, image, video } = await renderMacbookImage({
    left: 0.25,
    top: 0.1,
    width: 0.5,
    height: 0.5,
  });
  try {
    expect(image.style.width).toBe('1000px');
    expect(image.style.height).toBe('800px');
    expect(image.style.transform).toBe('translateY(22px)');
    expect(host.querySelector('.rc-macbook')).toBeNull();
    // The 16:10 stream keeps its shape, 500 × 312.5, centered in the opening: its center is 280
    // down the frame, 120 above the frame's, and 22 below the switch.
    expect(video.style.width).toBe('500px');
    expect(video.style.height).toBe('312.5px');
    const [dx, dy] = offsets(video.style.transform);
    expect(dx).toBeCloseTo(0, 6);
    expect(dy).toBeCloseTo(-98, 6);
    // Black glass fills the whole opening behind the stream, where a stream of another shape
    // would leave bars.
    const glass = host.querySelector<HTMLElement>('.rc-macbook-screen')!;
    expect(glass.style.width).toBe('500px');
    expect(glass.style.height).toBe('400px');
    const [glassX, glassY] = offsets(glass.style.transform);
    expect(glassX).toBeCloseTo(0, 6);
    expect(glassY).toBeCloseTo(80 + 200 - 400 + 22, 6);
  } finally {
    await act(async () => root.unmount());
    host.remove();
    vi.restoreAllMocks();
  }
});

it('starts the stream at the top of a notched screen, under the notch', async () => {
  const { host, root, video } = await renderMacbookImage({
    left: 0.25,
    top: 0.1,
    width: 0.5,
    height: 0.5,
    notch: 0.1,
  });
  try {
    // The 16:10 stream, 500 × 312.5, starts at the opening's top, 80 down the frame, so the notch
    // the image draws there covers the top of its menu bar; its bar is at the bottom.
    expect(video.style.width).toBe('500px');
    expect(video.style.height).toBe('312.5px');
    const [, dy] = offsets(video.style.transform);
    expect(dy).toBeCloseTo(80 + 156.25 - 400 + 22, 6);
  } finally {
    await act(async () => root.unmount());
    host.remove();
    vi.restoreAllMocks();
  }
});

// A phone or tablet has no hover and no wheel: a finger is the left button, two fingers scroll.
it('turns touches on a macOS guest into presses, drags and scrolls', async () => {
  stubContainerSize(1114, 2000);
  vi.spyOn(HTMLVideoElement.prototype, 'videoWidth', 'get').mockReturnValue(1600);
  vi.spyOn(HTMLVideoElement.prototype, 'videoHeight', 'get').mockReturnValue(1000);
  const rect = { left: 0, top: 0, right: 800, bottom: 500, width: 800, height: 500, x: 0, y: 0 };
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ ...rect, toJSON: () => rect });
  const { host, root, video } = await renderMacOS({ animateLid: false });
  const touch = async (type: string, points: [number, number][]) => {
    const event = new Event(type, { bubbles: true, cancelable: true });
    const touches = points.map(([clientX, clientY]) => ({ clientX, clientY }));
    Object.defineProperty(event, 'touches', { value: type === 'touchend' ? [] : touches });
    Object.defineProperty(event, 'changedTouches', { value: touches });
    await act(async () => video.dispatchEvent(event));
  };
  const sent = () =>
    sendControl.mock.calls.map(([data]) => {
      const view = new DataView(data as ArrayBuffer);
      if (view.getUint8(0) === CONTROL_MSG_TYPE.INJECT_MOUSE_EVENT) {
        return [
          'pointer',
          view.getUint8(1),
          view.getInt32(2, true),
          view.getInt32(6, true),
          view.getInt32(14, true),
        ];
      }
      if (view.getUint8(0) === CONTROL_MSG_TYPE.INJECT_MAC_SCROLL) {
        return [
          'scroll',
          view.getInt32(1, true),
          view.getInt32(5, true),
          view.getFloat32(13, true),
          view.getFloat32(17, true),
        ];
      }
      return ['other'];
    });
  try {
    sendControl.mockClear();
    // A tap at the middle of the 800 × 500 view is a click at the middle of the 1600 × 1000 guest.
    await touch('touchstart', [[400, 250]]);
    await touch('touchmove', [[410, 260]]);
    await touch('touchend', [[410, 260]]);
    expect(sent()).toEqual([
      ['pointer', MAC_INPUT_ACTION.DOWN, 800, 500, 1],
      ['pointer', MAC_INPUT_ACTION.MOVE, 820, 520, 1],
      ['pointer', MAC_INPUT_ACTION.UP, 820, 520, 0],
    ]);
    sendControl.mockClear();
    // Two fingers moving up scroll the content up, as on a trackpad.
    await touch('touchstart', [
      [300, 300],
      [500, 300],
    ]);
    await touch('touchmove', [
      [300, 280],
      [500, 280],
    ]);
    await touch('touchend', []);
    // The fingers moved 20 CSS pixels over a view at half the guest's size: 40 of the guest's.
    expect(sent()).toEqual([['scroll', 800, 560, 0, 40]]);
    sendControl.mockClear();
    // A second finger landing just after the first scrolls, with no click.
    await touch('touchstart', [[300, 300]]);
    await touch('touchstart', [
      [300, 300],
      [500, 300],
    ]);
    await touch('touchmove', [
      [300, 290],
      [500, 290],
    ]);
    await touch('touchend', []);
    expect(sent()).toEqual([['scroll', 800, 580, 0, 20]]);
    sendControl.mockClear();
    // A tap that does not move clicks where it landed.
    await touch('touchstart', [[200, 100]]);
    await touch('touchend', [[200, 100]]);
    expect(sent()).toEqual([
      ['pointer', MAC_INPUT_ACTION.DOWN, 400, 200, 1],
      ['pointer', MAC_INPUT_ACTION.UP, 400, 200, 0],
    ]);
    sendControl.mockClear();
    // A finger that holds still presses, so it can drag from there.
    await touch('touchstart', [[200, 100]]);
    await vi.waitFor(() => expect(sent()).toEqual([['pointer', MAC_INPUT_ACTION.DOWN, 400, 200, 1]]));
    await touch('touchend', [[200, 100]]);
  } finally {
    await act(async () => root.unmount());
    host.remove();
    vi.restoreAllMocks();
  }
});

it('opens the 3D MacBook before the 2D image has loaded', async () => {
  stubContainerSize(1000, 844);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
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
  const assets = {
    macos: { frame: 'data:image/webp;base64,', screen: { left: 0, top: 0, width: 1, height: 1 } },
  };
  await act(async () =>
    root.render(
      <RemoteControl url="wss://example.com/v1/macos_eu_test/endpointWebSocket" token="t" assets={assets} />,
    ),
  );
  try {
    // The image has no size yet, so the 2D layout waits, but 3D needs only the stream's shape.
    const deep = host.querySelectorAll<HTMLButtonElement>('[aria-label="MacBook rendering"] button')[1]!;
    await act(async () => deep.click());
    await vi.waitFor(() => expect(host.querySelector('[role="alert"]')?.textContent).toContain('WebGL'));
  } finally {
    await act(async () => root.unmount());
    host.remove();
    vi.restoreAllMocks();
  }
});

// The 2D view takes input until the 3D MacBook appears, so it must let go of what it holds then.
it('lets go of a 2D press and drops a pending touch when the 3D MacBook appears', async () => {
  stubContainerSize(1114, 2000);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  vi.spyOn(HTMLVideoElement.prototype, 'videoWidth', 'get').mockReturnValue(1600);
  vi.spyOn(HTMLVideoElement.prototype, 'videoHeight', 'get').mockReturnValue(1000);
  const rect = { left: 0, top: 0, right: 800, bottom: 500, width: 800, height: 500, x: 0, y: 0 };
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ ...rect, toJSON: () => rect });
  const { host, root, video } = await renderMacOS({ animateLid: false });
  const touch = async (type: string, points: [number, number][]) => {
    const event = new Event(type, { bubbles: true, cancelable: true });
    const touches = points.map(([clientX, clientY]) => ({ clientX, clientY }));
    Object.defineProperty(event, 'touches', {
      value: type === 'touchend' || type === 'touchcancel' ? [] : touches,
    });
    Object.defineProperty(event, 'changedTouches', { value: touches });
    await act(async () => video.dispatchEvent(event));
  };
  const pointers = () =>
    sendControl.mock.calls
      .map(([data]) => new DataView(data as ArrayBuffer))
      .filter((view) => view.getUint8(0) === CONTROL_MSG_TYPE.INJECT_MOUSE_EVENT)
      .map((view) => [
        view.getUint8(1),
        view.getInt32(2, true),
        view.getInt32(6, true),
        view.getInt32(14, true),
      ]);
  try {
    sendControl.mockClear();
    // A cancelled touch, which the system took for its own gesture, clicks nothing.
    await touch('touchstart', [[200, 100]]);
    await touch('touchcancel', [[200, 100]]);
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(pointers()).toEqual([]);
    // A button held in 2D, and a finger still pending, when the 3D MacBook takes over.
    await act(async () =>
      video.dispatchEvent(
        new MouseEvent('mousedown', {
          bubbles: true,
          cancelable: true,
          clientX: 400,
          clientY: 250,
          buttons: 1,
        }),
      ),
    );
    await touch('touchstart', [[200, 100]]);
    const deep = host.querySelectorAll<HTMLButtonElement>('[aria-label="MacBook rendering"] button')[1]!;
    await act(async () => deep.click());
    await vi.waitFor(() => expect(host.querySelector('[role="alert"]')?.textContent).toContain('WebGL'));
    await new Promise((resolve) => setTimeout(resolve, 200));
    // The button goes up where it went down, and the pending finger never presses.
    expect(pointers()).toEqual([
      [MAC_INPUT_ACTION.DOWN, 800, 500, 1],
      [MAC_INPUT_ACTION.UP, 800, 500, 0],
    ]);
  } finally {
    await act(async () => root.unmount());
    host.remove();
    vi.restoreAllMocks();
  }
});

// Windows and Chrome instances speak the macOS input protocol, so their URLs get the desktop
// pointer and Mac key codes. Without a frame image in the assets, as in the lite entry, they get no
// MacBook around their screens.
it.each([
  ['Windows', 'windows'],
  ['Chrome', 'chrome'],
])('drives a %s guest as a desktop and streams it without a frame', async (_name, kind) => {
  vi.spyOn(HTMLVideoElement.prototype, 'videoWidth', 'get').mockReturnValue(1600);
  vi.spyOn(HTMLVideoElement.prototype, 'videoHeight', 'get').mockReturnValue(1000);
  const rect = { left: 0, top: 0, right: 800, bottom: 500, width: 800, height: 500, x: 0, y: 0 };
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ ...rect, toJSON: () => rect });
  const { host, root, video } = await renderInstance(
    `wss://example.com/v1/${kind}_eu_test/endpointWebSocket`,
  );
  try {
    expect(host.querySelector('.rc-macbook')).toBeNull();
    expect(video.classList).toContain('rc-video-frameless');
    expect(video.classList).toContain('rc-video-loading-desktop');

    sendControl.mockClear();
    await act(async () => {
      video.dispatchEvent(
        new MouseEvent('mousedown', { clientX: 400, clientY: 250, buttons: 1, bubbles: true }),
      );
      video.dispatchEvent(
        new KeyboardEvent('keydown', { code: 'ControlLeft', key: 'Control', ctrlKey: true, bubbles: true }),
      );
      video.dispatchEvent(
        new KeyboardEvent('keydown', { code: 'KeyC', key: 'c', ctrlKey: true, bubbles: true }),
      );
    });
    const pointer = new DataView(sendControl.mock.calls[0]![0] as ArrayBuffer);
    expect([pointer.getUint8(0), pointer.getInt32(2, true), pointer.getInt32(6, true)]).toEqual([
      CONTROL_MSG_TYPE.INJECT_MOUSE_EVENT,
      800,
      500,
    ]);
    expect(macKeys()).toEqual([
      [MAC_INPUT_ACTION.DOWN, 0x3b],
      [MAC_INPUT_ACTION.DOWN, 0x08],
    ]);

    const menu = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    video.dispatchEvent(menu);
    expect(menu.defaultPrevented).toBe(true);

    // The hardware cursor is separate from the video, so the page's pointer must stay visible.
    await act(async () => {
      video.dispatchEvent(new MouseEvent('mousemove', { clientX: 400, clientY: 250, bubbles: true }));
    });
    expect(host.querySelector<HTMLElement>('.rc-container')!.style.cursor).toBe('');
  } finally {
    await act(async () => root.unmount());
    host.remove();
    vi.restoreAllMocks();
  }
});

// A macOS guest's stream leaves out its hardware cursor, so the page's pointer stays over its screen.
it("keeps the page's pointer over a macOS guest's screen", async () => {
  vi.spyOn(HTMLVideoElement.prototype, 'videoWidth', 'get').mockReturnValue(1600);
  vi.spyOn(HTMLVideoElement.prototype, 'videoHeight', 'get').mockReturnValue(1000);
  const rect = { left: 0, top: 0, right: 800, bottom: 500, width: 800, height: 500, x: 0, y: 0 };
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ ...rect, toJSON: () => rect });
  const { host, root, video } = await renderMacOS({ showFrame: false });
  try {
    sendControl.mockClear();
    await act(async () => {
      video.dispatchEvent(new MouseEvent('mousemove', { clientX: 400, clientY: 250, bubbles: true }));
    });
    // The move still reaches the guest.
    expect(new DataView(sendControl.mock.calls[0]![0] as ArrayBuffer).getUint8(0)).toBe(
      CONTROL_MSG_TYPE.INJECT_MOUSE_EVENT,
    );
    expect(host.querySelector<HTMLElement>('.rc-container')!.style.cursor).toBe('');
  } finally {
    await act(async () => root.unmount());
    host.remove();
    vi.restoreAllMocks();
  }
});

// What each browser reports for Caps Lock tapped on, then off.
it.each([
  ['Safari and Chrome on a Mac', 'MacIntel', ['keydown'], ['keyup']],
  ['Firefox on a Mac', 'MacIntel', ['keydown'], ['keydown']],
  ['a browser on Windows', 'Win32', ['keydown', 'keyup'], ['keydown', 'keyup']],
])('presses Caps Lock in a desktop guest once per tap in %s', async (_, platform, on, off) => {
  vi.spyOn(navigator, 'platform', 'get').mockReturnValue(platform);
  const { host, root, video } = await renderMacOS();
  const tap = async (types: string[], modifierCapsLock: boolean) => {
    sendControl.mockClear();
    for (const type of types) {
      await act(async () => {
        video.dispatchEvent(
          new KeyboardEvent(type, { code: 'CapsLock', key: 'CapsLock', modifierCapsLock, bubbles: true }),
        );
      });
    }
    return macKeys();
  };
  const down = [MAC_INPUT_ACTION.DOWN, 0x39];
  const up = [MAC_INPUT_ACTION.UP, 0x39];
  try {
    await act(async () => video.focus());
    // On a Mac the press that turns the lock on is held until the next tap.
    const mac = platform === 'MacIntel';
    expect(await tap(on, true)).toEqual(mac ? [down] : [down, up]);
    expect(await tap(off, false)).toEqual(mac ? [up, down, up] : [down, up]);
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});
