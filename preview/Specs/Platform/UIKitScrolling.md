# UIKit's scroll views

## Behaviour

- **Scroll views** move like SwiftUI's, and pull past an end only if there is something to scroll or `alwaysBounce…` is on.
- `contentOffset` may be set to any place, also beyond the content. Only when the content becomes smaller does it move back to the last place that fills the view. Setting `contentInset` does not move it.
- `scrollRectToVisible` moves as little as shows the whole place, and never past an end.
- The place of a view inside, converted to a view outside, follows what is shown. `bounds` starts at `contentOffset`.
- A drag tells the delegate, in this order: `WillBeginDragging`, `DidScroll`…, `WillEndDragging` with the speed in points per millisecond, `DidEndDragging`, `WillBeginDecelerating`, `DidScroll`…, `DidEndDecelerating`. The two in the middle do not come if the finger was still. `isTracking` ends with the finger, `isDragging` only when content rests.
- `setContentOffset(_:animated:)` tells `DidEndScrollingAnimation` at its end, and nothing if it is already there.
- **Constraints** between a scroll view and what is in it are about its content for edges and centers, and about the view itself for its width and height. So a view pinned to all edges says how large the content is. `contentLayoutGuide` and `frameLayoutGuide` say which one is meant.
- **Zooming** gives the view from `viewForZooming` a scale, whose `frame` grows with it, and makes that the `contentSize`. What was in the middle stays there, up to the ends. `zoom(to:)` makes a place as large as fits, in the middle.
- `systemLayoutSizeFitting` follows from the constraints of what is inside. A required width stays as it is, and text wraps in it.

## Evidence

Measured on 30 December 2026 on iOS 27.2 (iPhone 18 Pro), with apps that write down each call and frame. `Tests/Apps/Scrolling.swift` is one of them. `ScrollingTests` checks in Chrome that the same lines come out.

## Open questions

- Pinching past the smallest and largest scale. iOS lets go past them and springs back.
- A scroll view that has never been on the screen: going from a scale of 2 to 4 moved it to its last place, not to the middle.
- A finger that moves both ways at once. Only the direction it began in is followed.
- `decelerationRate`, and the indicator at the bottom.
