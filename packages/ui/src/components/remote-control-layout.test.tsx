import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { RemoteControl } from './remote-control';
import { defaultRemoteControlAssets } from '../frame-assets';

const { createDeviceStream } = vi.hoisted(() => ({
  createDeviceStream: vi.fn(() => ({
    attachVideo: vi.fn(),
    attachAudio: vi.fn(),
    start: vi.fn(),
    dispose: vi.fn(),
    updateOptions: vi.fn(),
    bumpActivity: vi.fn(),
    pressButton: vi.fn(),
  })),
}));
vi.mock('../core/device-stream', () => ({ createDeviceStream }));

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('fits the tablet screen through resolution changes, rotation and container resizing', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const observers = new Set<() => void>();
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private callback: () => void) {
        observers.add(callback);
      }
      observe() {}
      disconnect() {
        observers.delete(this.callback);
      }
    },
  );
  let scale = 0.5;
  // These are the bundled artwork dimensions, rotated with the selected image.
  const frameSize = (image: HTMLImageElement) =>
    image.src.includes('landscape') ? [2798, 1837] : [1837, 2798];
  vi.spyOn(HTMLImageElement.prototype, 'clientWidth', 'get').mockImplementation(function () {
    return frameSize(this)[0]! * scale;
  });
  vi.spyOn(HTMLImageElement.prototype, 'clientHeight', 'get').mockImplementation(function () {
    return frameSize(this)[1]! * scale;
  });
  const host = document.createElement('div');
  const root = createRoot(host);
  try {
    await act(async () =>
      root.render(
        <RemoteControl
          url="wss://example.com/android_euna_test/ws"
          token="fixture"
          assets={defaultRemoteControlAssets}
        />,
      ),
    );
    const video = host.querySelector('video')!;
    const frame = host.querySelector('img')!;
    const setVideoSize = async (width: number, height: number, event: string) => {
      Object.defineProperties(video, {
        videoWidth: { configurable: true, value: width },
        videoHeight: { configurable: true, value: height },
      });
      await act(async () => video.dispatchEvent(new Event(event)));
      await act(async () => frame.dispatchEvent(new Event('load')));
    };
    // At half size, the visible screen is 1280 × 800, not the phone-sized 1346 × 841.
    await setVideoSize(1920, 1200, 'loadedmetadata');
    expect(frame.src).toContain('pixel_tablet_landscape');
    expect(parseFloat(video.style.width)).toBeCloseTo(1280);
    expect(video.style.height).toBe('auto');
    expect(video.style.aspectRatio).toBe('1920 / 1200');
    expect(parseFloat(video.style.borderRadius)).toBeCloseTo(16);

    await setVideoSize(960, 600, 'resize');
    expect(frame.src).toContain('pixel_tablet_landscape');
    expect(parseFloat(video.style.width)).toBeCloseTo(1280);

    await setVideoSize(600, 960, 'resize');
    expect(frame.src).toContain('pixel_tablet_portrait');
    expect(parseFloat(video.style.height)).toBeCloseTo(1280);
    expect(video.style.width).toBe('auto');
    expect(video.style.aspectRatio).toBe('600 / 960');
    expect(parseFloat(video.style.borderRadius)).toBeCloseTo(16);

    scale = 0.25;
    await act(async () => {
      for (const notify of observers) notify();
    });
    expect(parseFloat(video.style.height)).toBeCloseTo(640);
    expect(parseFloat(video.style.borderRadius)).toBeCloseTo(8);

    await setVideoSize(854, 534, 'resize');
    expect(frame.src).toContain('pixel_tablet_landscape');
    expect(parseFloat(video.style.width)).toBeCloseTo(640);
    expect(video.style.height).toBe('auto');

    await setVideoSize(1280, 720, 'resize');
    expect(frame.src).toContain('pixel9_black_landscape');
  } finally {
    await act(async () => root.unmount());
  }
});

it.each([
  // A 375 × 667 screen with square corners in a 429 × 889 frame, drawn at 3x.
  { model: 'iphone-se', art: 'iphonese', frame: [1287, 2667], screen: 667 / 889, radius: 0 },
  // A 390 × 844 screen with rounded corners in a 452 × 888 frame, drawn at 3x.
  { model: 'iphone-17e', art: 'iphone17e', frame: [1356, 2664], screen: 844 / 888, radius: 47.33 / 452 },
] as const)(
  'fits the $model screen opening in portrait and landscape',
  async ({ model, art, frame, screen, radius }) => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    );
    const [frameWidth, frameHeight] = frame;
    const scale = 0.5;
    const frameSize = (image: HTMLImageElement) =>
      image.src.includes('landscape') ? [frameHeight, frameWidth] : [frameWidth, frameHeight];
    vi.spyOn(HTMLImageElement.prototype, 'clientWidth', 'get').mockImplementation(function () {
      return frameSize(this)[0]! * scale;
    });
    vi.spyOn(HTMLImageElement.prototype, 'clientHeight', 'get').mockImplementation(function () {
      return frameSize(this)[1]! * scale;
    });
    const host = document.createElement('div');
    const root = createRoot(host);
    try {
      await act(async () =>
        root.render(
          <RemoteControl
            url="wss://example.com/ios_euna_test/ws"
            token="fixture"
            deviceModel={model}
            assets={defaultRemoteControlAssets}
          />,
        ),
      );
      const video = host.querySelector('video')!;
      const img = host.querySelector('img')!;
      const setVideoSize = async (width: number, height: number, event: string) => {
        Object.defineProperties(video, {
          videoWidth: { configurable: true, value: width },
          videoHeight: { configurable: true, value: height },
        });
        await act(async () => video.dispatchEvent(new Event(event)));
        await act(async () => img.dispatchEvent(new Event('load')));
      };
      await setVideoSize(750, 1334, 'loadedmetadata');
      expect(img.src).toContain(`${art}_black_bg`);
      expect(parseFloat(video.style.height)).toBeCloseTo(frameHeight * scale * screen);
      expect(parseFloat(video.style.borderRadius)).toBeCloseTo(frameWidth * scale * radius);

      await setVideoSize(1334, 750, 'resize');
      expect(img.src).toContain(`${art}_black_landscape_bg`);
      expect(parseFloat(video.style.width)).toBeCloseTo(frameHeight * scale * screen);
      expect(parseFloat(video.style.borderRadius)).toBeCloseTo(frameWidth * scale * radius);
    } finally {
      await act(async () => root.unmount());
    }
  },
);

it('streams a framed iOS model frameless when the assets lack its frame', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  const host = document.createElement('div');
  const root = createRoot(host);
  try {
    const { modelFrames: _, ...ios } = defaultRemoteControlAssets.ios!;
    await act(async () =>
      root.render(
        <RemoteControl
          url="wss://example.com/ios_euna_test/ws"
          token="fixture"
          deviceModel="iphone-se"
          assets={{ ...defaultRemoteControlAssets, ios }}
        />,
      ),
    );
    // The default iPhone frame has the wrong shape for an SE, so no frame is drawn at all.
    expect(host.querySelector('img[src*="iphone16pro"]')).toBeNull();
  } finally {
    await act(async () => root.unmount());
  }
});

it('picks the frame of an iPad, a Watch and an iPhone SE from the video shape alone', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  const ipad = defaultRemoteControlAssets.ios!.modelFrames!.ipad!;
  const ipadPro13 = defaultRemoteControlAssets.ios!.modelFrames!['ipad-pro-13']!;
  const watch = defaultRemoteControlAssets.ios!.modelFrames!.watch!;
  const frameSize = (image: HTMLImageElement) =>
    image.getAttribute('src') === ipadPro13.frameLandscape ? [1472, 1128]
    : image.getAttribute('src') === watch.frame ? [552, 592]
    : [930, 1306];
  vi.spyOn(HTMLImageElement.prototype, 'clientWidth', 'get').mockImplementation(function () {
    return frameSize(this)[0]!;
  });
  vi.spyOn(HTMLImageElement.prototype, 'clientHeight', 'get').mockImplementation(function () {
    return frameSize(this)[1]!;
  });
  const host = document.createElement('div');
  const root = createRoot(host);
  const render = (id: string) =>
    act(async () =>
      root.render(
        <RemoteControl
          url={`wss://example.com/${id}/ws`}
          token="fixture"
          assets={defaultRemoteControlAssets}
        />,
      ),
    );
  const setVideoSize = async (width: number, height: number) => {
    const video = host.querySelector('video')!;
    Object.defineProperties(video, {
      videoWidth: { configurable: true, value: width },
      videoHeight: { configurable: true, value: height },
    });
    await act(async () => video.dispatchEvent(new Event('resize')));
    await act(async () => host.querySelector('img')?.dispatchEvent(new Event('load')));
    return video;
  };
  try {
    await render('ios_euna_test');
    // An 11-inch iPad, downscaled.
    let video = await setVideoSize(834, 1210);
    expect(host.querySelector('img')!.getAttribute('src')).toBe(ipad.frame);
    expect(parseFloat(video.style.width)).toBeCloseTo(834);
    expect(parseFloat(video.style.height)).toBeCloseTo(1210);

    // A 13-inch iPad, turned to landscape.
    video = await setVideoSize(2752, 2064);
    expect(host.querySelector('img')!.getAttribute('src')).toBe(ipadPro13.frameLandscape);
    expect(parseFloat(video.style.width)).toBeCloseTo(1376);
    expect(parseFloat(video.style.height)).toBeCloseTo(1032);

    // An iPad mini.
    await setVideoSize(1488, 2266);
    expect(host.querySelector('img')!.getAttribute('src')).toBe(
      defaultRemoteControlAssets.ios!.modelFrames!['ipad-mini']!.frame,
    );

    // A 46 mm Watch.
    video = await setVideoSize(416, 496);
    expect(host.querySelector('img')!.getAttribute('src')).toBe(watch.frame);
    expect(parseFloat(video.style.width)).toBeCloseTo(416);
    expect(parseFloat(video.style.height)).toBeCloseTo(496);

    await setVideoSize(750, 1334);
    expect(host.querySelector('img')!.src).toContain('iphonese');

    await setVideoSize(1206, 2622);
    expect(host.querySelector('img')!.src).toContain('iphone16pro');

    // A new instance starts over, whatever the last one was.
    await setVideoSize(416, 496);
    await setVideoSize(0, 0);
    await render('ios_euna_other');
    expect(host.querySelector('img')!.src).toContain('iphone16pro');
  } finally {
    await act(async () => root.unmount());
  }
});

it('brings back a portrait-only frame when the device turns back to portrait', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  const host = document.createElement('div');
  const root = createRoot(host);
  try {
    await act(async () =>
      root.render(
        <RemoteControl
          url="wss://example.com/ios_euna_test/ws"
          token="fixture"
          deviceModel="ipad"
          assets={{ ios: { modelFrames: { ipad: { frame: 'portrait.png' } } } }}
        />,
      ),
    );
    const video = host.querySelector('video')!;
    const setVideoSize = async (width: number, height: number) => {
      Object.defineProperties(video, {
        videoWidth: { configurable: true, value: width },
        videoHeight: { configurable: true, value: height },
      });
      await act(async () => video.dispatchEvent(new Event('resize')));
    };
    vi.spyOn(HTMLImageElement.prototype, 'clientWidth', 'get').mockReturnValue(930);
    vi.spyOn(HTMLImageElement.prototype, 'clientHeight', 'get').mockReturnValue(1306);
    await setVideoSize(1210, 834);
    expect(host.querySelector('img')).toBeNull();
    await setVideoSize(834, 1210);
    expect(host.querySelector('img')).not.toBeNull();
  } finally {
    await act(async () => root.unmount());
  }
});

it('keeps the live stream when only the frame model changes', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  createDeviceStream.mockClear();
  const host = document.createElement('div');
  const root = createRoot(host);
  // A host may learn the model after the stream connects, e.g. from the instance's labels.
  const render = (deviceModel?: 'iphone-se' | 'iphone-17e') =>
    act(async () =>
      root.render(
        <RemoteControl
          url="wss://example.com/ios_euna_test/ws"
          token="fixture"
          deviceModel={deviceModel}
          assets={defaultRemoteControlAssets}
        />,
      ),
    );
  try {
    await render();
    await render('iphone-se');
    await render('iphone-17e');
    expect(createDeviceStream).toHaveBeenCalledTimes(1);
  } finally {
    await act(async () => root.unmount());
  }
});

it.each([
  { model: 'iphone-se', frame: [1287, 2667], home: true },
  { model: 'iphone-17e', frame: [1356, 2664], home: false },
] as const)(
  'offers a home button on the frame only where the art has one: $model',
  async ({ model, frame, home }) => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    );
    const [frameWidth, frameHeight] = frame;
    const scale = 0.5;
    const frameSize = (image: HTMLImageElement) =>
      image.src.includes('landscape') ? [frameHeight, frameWidth] : [frameWidth, frameHeight];
    vi.spyOn(HTMLImageElement.prototype, 'clientWidth', 'get').mockImplementation(function () {
      return frameSize(this)[0]! * scale;
    });
    vi.spyOn(HTMLImageElement.prototype, 'clientHeight', 'get').mockImplementation(function () {
      return frameSize(this)[1]! * scale;
    });
    createDeviceStream.mockClear();
    const host = document.createElement('div');
    const root = createRoot(host);
    try {
      await act(async () =>
        root.render(
          <RemoteControl
            url="wss://example.com/ios_euna_test/ws"
            token="fixture"
            deviceModel={model}
            assets={defaultRemoteControlAssets}
          />,
        ),
      );
      const video = host.querySelector('video')!;
      const img = host.querySelector('img')!;
      const setVideoSize = async (width: number, height: number, event: string) => {
        Object.defineProperties(video, {
          videoWidth: { configurable: true, value: width },
          videoHeight: { configurable: true, value: height },
        });
        await act(async () => video.dispatchEvent(new Event(event)));
        await act(async () => img.dispatchEvent(new Event('load')));
      };
      await setVideoSize(750, 1334, 'loadedmetadata');
      const button = () => host.querySelector<HTMLButtonElement>('button[aria-label="Home"]');
      if (!home) {
        expect(button()).toBeNull();
        return;
      }
      // The SE's home button is 64 points across, 389 points below the center of an 889-point frame.
      const longSide = frameHeight * scale;
      expect(button()!.style.top).toBe(`calc(50% + ${(longSide * 389) / 889}px)`);
      expect(button()!.style.left).toBe('50%');
      expect(parseFloat(button()!.style.width)).toBeCloseTo((longSide * 64) / 889);

      await act(async () => button()!.click());
      const client = createDeviceStream.mock.results[0]!.value;
      expect(client.pressButton).toHaveBeenCalledExactlyOnceWith('home');

      // Turned counterclockwise, the home button sits right of the center.
      await setVideoSize(1334, 750, 'resize');
      expect(button()!.style.left).toBe(`calc(50% + ${(longSide * 389) / 889}px)`);
      expect(button()!.style.top).toBe('50%');
    } finally {
      await act(async () => root.unmount());
    }
  },
);
