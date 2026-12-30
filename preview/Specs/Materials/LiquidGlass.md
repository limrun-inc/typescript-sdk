# Liquid Glass

Measured on iOS 26.4, over colored stripes. All sizes are in points, and colors go from 0 to 1.

## Behaviour

Glass shows what lies behind it: blurred a little, with other colors, and bent along its rim as by a lens.

**The lens.** The middle is flat. Within a rim of width R, a point at depth d shows what lies farther inside, by

A · (1 − √(1 − t²)), where t = 1 − d / R, but by no more than A / 2.

| Glass at least 64 pt high | R | A | Blur (standard deviation) |
| --- | --- | --- | --- |
| Regular | 11.3 | 82 | 2.6 |
| Clear | 19 | 74 | 1.4 |

Smaller glass bends less. With h as the shorter side, R shrinks with √(h / 64) and A with (h / 64)^1.75.

**Color.**

- Regular glass doubles the saturation of what is behind it, then covers it with 72% of a white of 0.984. Values outside 0 to 1 in between are kept.
- Clear glass makes everything brighter by about 0.09.
- Tinted glass has the color of its tint. Over dark things it is darker, by up to 17% over black.

**Light.** The edge is brighter for about half a point: by 0.12 for regular glass and 0.2 for clear glass, mostly at the top and the bottom.

**Shadow.** Regular and tinted glass have a black shadow of 14.6%, with a blur of 18 and 7.5 lower than the glass. It only depends on the distance from the glass, so small pieces have one as dark as large ones. Clear glass has none.

**Joining.** Pieces of glass in one container flow together when they are closer than its spacing. Circles of 60 pt that are 10 pt apart, with a spacing of 30, have a neck 22.5 pt high between them. The bend follows the joined outline, and the middle of the neck is flat. They have one shadow.

**Large glass**, such as alerts and sheets at the medium detent, is blurred more and covers more, so that text on it can be read.

## Evidence

- Kinds, tint, light and shadow: `Examples/Glass/Recordings/kinds/kinds.ios.png`.
- Joining: the same picture, and `Examples/Glass/Recordings/join/split.ios.*`.
- Large glass: `Examples/Gallery/Recordings/alert/asking.ios.png` and `Examples/Tasks/Recordings/swipe/editing.ios.png`.

## Open questions

- Light or dark glass depends on what is behind it, not only on the appearance: over a bright background it stays light in dark mode, and text on it turns black. See `Examples/Glass/Recordings/kinds/dark.ios.png`. Where the change happens, and whether light mode has the same over a dark background, is not measured. We only follow the appearance.
- Sizes between 34 and 60 pt, and glass with more than one tint in a container.
- What interactive glass does under a finger.
