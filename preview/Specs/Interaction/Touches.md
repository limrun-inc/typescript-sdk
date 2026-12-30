# What a touch reaches

## Behaviour

- A gesture takes touches where its view draws something. The space between the parts of a stack, padding, `Color.clear`, a gradient of clear colors and a view with an opacity of 0 draw nothing.
- How faint something is does not matter: an opacity of 0.01, or a color with an alpha of 0.001, is touched.
- A shape is touched where it is filled or where its line is, not in the rest of its frame. A text, an image, a symbol and a `Canvas` are touched anywhere in their frame.
- What `clipShape` cuts off cannot be touched.
- `contentShape` replaces all this for the view it is on. Touches count within the shape, also where nothing is drawn or outside of the frame. Elsewhere neither the view nor what is in it is touched.
- A button with the `plain` style or a `ButtonStyle` of the app is touched like a gesture on its label. With the usual, `borderless` and other built-in styles, it is touched anywhere in its frame.
- A finger next to a view still means it, up to 15 points from what can be touched. If there are several, it means the nearest. If the finger is on a view with a gesture of its own, it means that one.

## Evidence

Measured on 30 December 2026 on iOS 27.2 (iPhone 18 Pro) with an app that writes down each touch, by tapping at known places:

| Distance to a 40 pt square | Touched |
| --- | --- |
| 5, 9.7, 14.7 pt | yes |
| 15.9, 17, 18, 19.8 pt | no |
| 9.7 pt right and 10 pt below | yes |
| 12 pt right and 12 pt below | no |

A text took touches 15.5 pt away, and not 23 pt. Between two squares 20 pt apart, 7 pt from one is that one. `Tests/Apps/Touches.swift` has the same kinds of views, and `TouchTests` checks them in Chrome.

## Open questions

- A finger near a button that lies on a larger view, where the larger view has the gesture and the button is in it.
- Whether a context menu opens between the parts of a stack.
- Rows of a list, and the edges of sheets.
- The even-odd rule of `contentShape`, and its other kinds, such as `dragPreview`.
- Whether iOS 26.4 has the same distances.
