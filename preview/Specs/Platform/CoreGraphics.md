# Colors and bitmaps of Core Graphics

Measured on iOS 26.4.

## Behaviour

- `CGColor(red:green:blue:alpha:)` is a color of Generic RGB, not of sRGB. Its components are what the app gave, but it is drawn lighter: (0.13, 0.16, 0.32) shows as (44, 56, 101), not (33, 41, 82). Generic RGB has a gamma of 1.8. After that, red, green and blue in linear sRGB are

  | | red | green | blue |
  | --- | --- | --- | --- |
  | red | 1.0252 | -0.0266 | 0.0013 |
  | green | 0.0194 | 0.9480 | 0.0326 |
  | blue | -0.0018 | -0.0014 | 1.0032 |

- `CGColor(srgbRed:green:blue:alpha:)` and `UIColor` are sRGB.
- An RGB bitmap needs to say what its fourth byte is. Without that, or if the colors are not multiplied by the opacity, there is no context.
- Zero bytes per row means as many as the pixels need, rounded up to 64.
- Cropping an image takes every pixel that the rectangle touches.

## Evidence

- `VALUE image.generic.*`, `image.cropped` and `image.drawn.*` in `Conformance/Recordings/iOS-26.4.txt`, from `Conformance/Platform/ImageFileValues.swift`.
- The photo in `Examples/Darkroom/Recordings/looks/original.ios.png`.
- The table comes from converting colors with the public `CGColor.converted(to:intent:options:)` on macOS 27. It gives the pixels that iOS draws.

## Open questions

- Colors outside of sRGB are cut off. How screens with wide color show them is not measured.
- Colors in Display P3 are drawn as if they were sRGB.
