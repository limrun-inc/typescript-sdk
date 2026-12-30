# Where scrolling stops, and what an app is told

Measured on iOS 27.2 with cards 280 points wide, 16 apart, in a screen 402 points wide with content margins of 20.

## Snapping to views

- `scrollTargetLayout()` makes the views directly in a layout the targets. Content stops where a target begins.
- The target closest to where content would come to rest wins, with a switch halfway between two targets. The
  direction of the finger does not matter.
- `.automatic`, `.always`, `.alwaysByFew` and `.alwaysByOne` stop at most one target after the one that is closest when
  the finger lifts. `.never` goes as far as the speed carries it. A behavior of the app that calls one of them is not
  limited on iOS.
- `.paging` goes to the closest multiple of the container's size, so margins shorten a page.

An app's own `ScrollTargetBehavior` gets a rectangle whose origin counts from the start of the content, without margins,
and whose size is the container's. The velocity is in points per millisecond.

## Geometry

| Value | With margins of 20 | Under a navigation bar, margin 10 |
| --- | --- | --- |
| `contentOffset` at rest | -20 | -126 |
| `contentInsets` | 20 and 20 | top 126, bottom 44 |
| `containerSize` | 362 | 704 of 874 |
| `visibleRect` | 402 wide | 874 high |

`bounds` is the offset with the container's size. The action first hears a change from a geometry of zeros.

## Phases

| What happens | Phases |
| --- | --- |
| A finger scrolls | `idle`, `interacting`, `decelerating`, `idle` |
| The app scrolls with an animation | `idle`, `animating`, `idle` |
| The app scrolls without one | none |

## Position

- `scrollPosition(id:)` follows the finger: it names the target that begins closest to the start of the container, or
  with an anchor the one whose anchor is closest to the container's. It is `nil` until something scrolls.
- Views need ids: `ForEach(0..<20)` has none for this, `ForEach(0..<20, id: \.self)` does.
- `ScrollPosition` names what `scrollTo` was called with: an id, an edge or a point, and `nil` for the others. While a
  finger scrolls it names the target, or if there are none it is `isPositionedByUser` and names nothing.

## Open questions

- When iOS says `tracking`. A swipe goes straight to `interacting`.
- Lazy stacks guess the size of views that are off screen, so far targets were up to 20 points off on iOS.
- What the limits do on an iPad, where Apple's documentation says `.automatic` differs.
