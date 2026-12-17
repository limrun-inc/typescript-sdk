// Limrun's bundled device frames and boot logos. Imported only by the default
// entry so `@limrun/ui/lite` ships without ~600 KB of inlined artwork.
import type { RemoteControlAssets } from './components/remote-control';
import iphoneFrame from './assets/iphone16pro_black_bg.webp';
import iphoneFrameLandscape from './assets/iphone16pro_black_landscape_bg.webp';
import iphoneSEFrame from './assets/iphonese_black_bg.webp';
import iphoneSEFrameLandscape from './assets/iphonese_black_landscape_bg.webp';
import iphone17eFrame from './assets/iphone17e_black_bg.webp';
import iphone17eFrameLandscape from './assets/iphone17e_black_landscape_bg.webp';
import ipadFrame from './assets/ipad_pro_portrait.svg';
import ipadFrameLandscape from './assets/ipad_pro_landscape.svg';
import ipadPro13Frame from './assets/ipad_pro_13_portrait.svg';
import ipadPro13FrameLandscape from './assets/ipad_pro_13_landscape.svg';
import ipadMiniFrame from './assets/ipad_mini_portrait.svg';
import ipadMiniFrameLandscape from './assets/ipad_mini_landscape.svg';
import ipadHomeButtonFrame from './assets/ipad_home_button_portrait.svg';
import ipadHomeButtonFrameLandscape from './assets/ipad_home_button_landscape.svg';
import watchFrame from './assets/apple_watch.svg';
import watchSEFrame from './assets/apple_watch_se.svg';
import watchUltraFrame from './assets/apple_watch_ultra.svg';
import pixelFrame from './assets/pixel9_black.webp';
import pixelFrameLandscape from './assets/pixel9_black_landscape.webp';
import pixelTabletFrame from './assets/pixel_tablet_portrait.webp';
import pixelTabletFrameLandscape from './assets/pixel_tablet_landscape.webp';
import appleLogo from './assets/Apple_logo_white.svg';
import androidBootLogo from './assets/android_boot.webp';
// Rendered by scripts/render-macbook-frame.ts from "macbook pro M3 16 inch 2024" by jackbaeten,
// CC BY 4.0 (https://sketchfab.com/3d-models/8e34fc2b303144f78490007d91ff57c4), with its
// wallpaper removed.
import macbookFrame from './assets/macbook_pro_frame.webp';
// Rendered by scripts/render-laptop-frame.ts from "Laptop" by keskin, CC BY 4.0
// (https://sketchfab.com/3d-models/laptop-f40e8dab87e34b1194d0a183f337961c), recoloured and without
// its textures.
import laptopFrame from './assets/laptop_frame.webp';
// Drawn by scripts/draw-browser-frame.swift.
import browserFrame from './assets/browser_window_frame.webp';

export const defaultRemoteControlAssets: RemoteControlAssets = {
  ios: {
    frame: iphoneFrame,
    frameLandscape: iphoneFrameLandscape,
    modelFrames: {
      'iphone-se': { frame: iphoneSEFrame, frameLandscape: iphoneSEFrameLandscape },
      'iphone-17e': { frame: iphone17eFrame, frameLandscape: iphone17eFrameLandscape },
      ipad: { frame: ipadFrame, frameLandscape: ipadFrameLandscape },
      'ipad-pro-13': { frame: ipadPro13Frame, frameLandscape: ipadPro13FrameLandscape },
      'ipad-mini': { frame: ipadMiniFrame, frameLandscape: ipadMiniFrameLandscape },
      'ipad-home-button': { frame: ipadHomeButtonFrame, frameLandscape: ipadHomeButtonFrameLandscape },
      watch: { frame: watchFrame },
      'watch-se': { frame: watchSEFrame },
      'watch-ultra': { frame: watchUltraFrame },
    },
    loadingLogo: appleLogo,
    model: () => import('./duo-model').then((module) => module.default),
  },
  android: {
    frame: pixelFrame,
    frameLandscape: pixelFrameLandscape,
    tabletFrame: pixelTabletFrame,
    tabletFrameLandscape: pixelTabletFrameLandscape,
    loadingLogo: androidBootLogo,
  },
  macos: {
    frame: macbookFrame,
    // The render's screen opening and its notch's share, which render-macbook-frame.ts reports.
    screen: { left: 0.022646, top: 0.032263, width: 0.954662, height: 0.876106, notch: 0.033124 },
    model: () => import('./macbook-model').then((module) => module.default),
  },
  windows: {
    frame: laptopFrame,
    // The render's screen opening, which render-laptop-frame.ts reports.
    screen: { left: 0.020979, top: 0.044977, width: 0.957362, height: 0.838233 },
    model: () => import('./laptop-model').then((module) => module.default),
  },
  chrome: {
    frame: browserFrame,
    // The drawing's screen opening, which draw-browser-frame.swift reports.
    screen: { left: 0.001558, top: 0.045238, width: 0.996885, height: 0.952381 },
  },
};
