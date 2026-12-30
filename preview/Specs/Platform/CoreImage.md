# Core Image filters

Measured on iOS 26.4.

## Behaviour

- Filters work on linear light. Gray is 0.2126 red, 0.7152 green and 0.0722 blue.
- **Color controls** apply the saturation, then the contrast around 0.5, then add the brightness.
- **Exposure** multiplies by two to the power of its value. **Gamma** is a power and **invert** is one minus the color, both in linear light.
- **Sepia** replaces a color with one that depends only on its gray, taken from a curve through 18 measured tones from black to (255, 254, 246). The intensity mixes it with the original in linear light.
- **Gaussian blur** makes the image larger by three times the radius on each side, rounded up. An image clamped to its extent has no edge to blur, and stays endless.
- **Edges** is the sum of the squared differences along both diagonals of two by two pixels, times the intensity. The first pixel is the upper left one, and beyond the image everything is black.
- **Vignette** multiplies with cos(2.301 d / (4 - r))^(1.5 i), where r is the radius within 0 to 2, i the intensity and d the distance from the middle. One unit of d is half of the shorter side times the square root of two.
- **Unsharp mask** adds the difference from a blurred copy, times the intensity.
- **Pixellate** makes squares from a corner at its center, and **crystallize** cells around scattered points. Both take the color at one point, not an average. Where the crystals are differs from iOS.
- **Photo effects** mono, noir and tonal turn a color into a gray and look that up in 18 measured tones. Mono takes the gray in linear light. Tonal adds 0.3 red, 0.6 green and 0.1 blue as screens count them.
- A constant color is endless. A filter with an unknown name is nil.

## Evidence

- `VALUE filter.*` in `Conformance/Recordings/iOS-26.4.txt`, from `Conformance/Platform/FilterValues.swift`.
- `Examples/Darkroom/Recordings/looks`: sepia, blur and color controls on the same photo.
- Edges, vignette, unsharp mask, pixellate and the photo effects were measured on macOS 27 in linear light, with grays, ramps and 3,000 random colors, by a program that is not in this repository.
- The tones of sepia were measured with gray images by a program that is not in this repository.

## Open questions

- How noir weighs colors. 0.7 red, 0.25 green and 0.05 blue is close for muted colors. Strong ones are up to 20 of 255 tones off on average.
- All other filters. The colored photo effects, color monochrome and vibrance need curves of their own.
