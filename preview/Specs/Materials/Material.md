# Materials

## Behaviour

- **A material** blurs what lies behind it, pulls its colors towards gray and maps its brightness to a narrower range. Thicker ones do more of both.
- The result is `tone(luma) + chroma × (color − luma)`. `tone` is a curve through the levels below, which are for grays of 0, 25, 50, 75 and 100 percent.
- `.thickMaterial` and `.ultraThickMaterial` look the same. `.bar` is what UIKit calls `systemChromeMaterial`. The other system styles of `UIBlurEffect` are the materials of SwiftUI.
- **The old styles** of `UIBlurEffect` make colors 1.8 times as vivid and then mix them with a gray. They do not follow the appearance. `.regular` is `.light` in light mode, `.prominent` is `.extraLight`, and both are `.dark` in dark mode.
- What lies outside a material never shows in it, however wide the blur.
- UIKit's materials follow `preferredColorScheme`, as SwiftUI's do.

| | light | chroma | dark | chroma |
| --- | --- | --- | --- | --- |
| ultra thin | .345 .509 .667 .82 .96 | .55 | .12 .25 .391 .536 .693 | .55 |
| thin | .557 .686 .788 .875 .961 | .54 | .122 .216 .298 .384 .49 | .54 |
| regular | .774 .818 .88 .935 .962 | .37 | .122 .208 .251 .278 .325 | .38 |
| thick | .914 .925 .949 .965 .961 | .17 | .122 .153 .165 .161 .145 | .18 |
| bar | .698 .824 .938 1 .969 | .27 | .072 .232 .291 .31 .341 | .5 |

| | black becomes | white becomes |
| --- | --- | --- |
| `.light` | .302 | 1 |
| `.extraLight` | .776 | .976 |
| `.dark` | .078 | .349 |

The blur is a normal distribution with a standard deviation of 22.5 points for ultra thin, 30 for regular, 29 for `.light` and 19.3 for `.dark`.

## Evidence

Measured on 30 December 2026 on iOS 26.4: every style over nine plain colors, in light and dark. The formula is at most 2 of 255 levels off. The blur was read from the edge between black and white, and that nothing shines in on iOS 27.2. `EffectTests` checks some of the levels and the edge.

## Open questions

- The blur of thin, thick, bar and `.extraLight`, for which we took that of their neighbours.
- iOS maps the brightness before it blurs and we do it after, which differs by a few levels near hard edges.
