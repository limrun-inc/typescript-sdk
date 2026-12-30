# Where an alignment guide still counts

## Behaviour

- `alignmentGuide` also counts when other modifiers follow it. A view with one view in it passes on the guides of that
  view, moved by where the view is inside it: `opacity`, `background`, `overlay`, `padding`, `frame`, `fixedSize`,
  `clipShape`, `aspectRatio`, `position`, a gesture, a button, and a stack with a single view.
- `offset` and `scaleEffect` do not move the guide.
- Stacks with several views do not pass on guides for the edges and centers, whether one or all of the views have them.
- `ScrollView`, `GeometryReader`, `LazyVStack` and `Grid` pass on nothing, and neither does a view for the guides of its
  background.

## Evidence

`ViewDimensions[explicit:]` as a `Layout` reads it, with Apple's SwiftUI on macOS 27.2. The view is 100 × 50, with 30
for `.leading` and 7 for `.top`; it is offered 300 × 200.

| Around it | Size | `.leading` | `.top` |
| --- | --- | --- | --- |
| nothing, `opacity`, `background`, `overlay`, `offset(5, 5)`, `scaleEffect(2)`, a stack of one | 100 × 50 | 30 | 7 |
| `padding(10)` | 120 × 70 | 40 | 17 |
| `frame(width: 200, height: 100)` | 200 × 100 | 80 | 32 |
| the same with `.topLeading` | 200 × 100 | 0 | 0 |
| `frame(maxWidth: .infinity)` | 300 × 50 | 130 | 7 |
| `position(x: 50, y: 50)` | 300 × 200 | 30 | 32 |
| `HStack`, `VStack` or `ZStack` with another view, with or without guides | | none | none |
| `ScrollView`, `GeometryReader`, `LazyVStack`, `Grid`, or as a background | | none | none |

## Open questions

- Not measured on iOS itself, nor for guides that an app defines in a stack with several views.
