# Default stack spacing

The gap a stack leaves between neighbours when it has no `spacing`. Measured on iOS 26.4 and 27.2.

## Behaviour

An `HStack` leaves 8 pt between any two views.

A `VStack` looks at the two edges that meet:

| Above | Below | Gap |
| --- | --- | --- |
| text | text with a style | the leading of the lower text: its line height less the height of its letters |
| text | text with `.system(size:)` or a custom font | 0 |
| text | symbol, or the reverse | 0 |
| symbol | symbol | 0 |
| text of size *s* | anything else | 0.607 × *s* + 0.22 |
| anything else | text of size *s* | 0.359 × *s* + 0.24 |
| anything else | anything else | 8 pt |

- All gaps are rounded up to thirds of a point. The leading of `body` is 22 less 20.29 points, so its gap is 2. At the largest text sizes it is negative, and texts overlap by up to 1.33 points.
- A stack takes the kind of its outermost view on that edge. An `HStack` counts as text if it holds text and symbols only, using its largest text.
- A frame with a height around a text turns both edges into "anything else", and padding the edges that it pads. A frame with a width only, a background, a border and an aspect ratio do not.
- A `Grid` leaves between two rows the widest gap that two cells above each other want. A view outside the rows is above and below all cells.
- There is no gap on either side of a `Spacer`, beyond the spacer's own minimum length.

## Evidence

`Conformance/Layout/SpacingCases.swift` and `StacksCases.swift`:

- Text on text: `vtext`, `vtitle`, `vv`, `ht`, `bg`. Larger text below: `lt`.
- Symbols: `ss`, `ts`.
- Text above a box: `tb`, `dv`, `bl`. Box above text: `pt`, `ft`, `slt`, `bl`.
- Box on box: `vbox`, `bb`.
- Rows: `hs`, `spacer`, `sp3`.

- All eleven styles above and below each other, above and below a box and a symbol, at five text sizes, and nine fonts without a style: a throwaway program on iOS 27.2 that asked `UIHostingController.sizeThatFits`.

- Frames, padding and grids: 50 stacks of two views on iOS 27.2, the same way.

## Open questions

- The exact law of the gaps between texts and boxes. The two formulas give the measured third of a point for 57 of 72 cases, and are one third off for the others.
- An `HStack` of only text was measured (`ht`). One that mixes text and symbols was not.
- Lines of different scripts, such as Arabic or Thai.
