# View controllers, hosted views and the edges of the screen

## Behaviour

- **A view controller** hears, in this order: `viewDidLoad`, `viewWillAppear`, `viewDidLayoutSubviews`, `viewDidAppear`. So do those whose views are inside another one's, whenever their view comes to the screen or leaves it.
- **`UIHostingController.view`** has the system's background color. SwiftUI's content is in its middle, or at its top left where it is as large as the view.
- It is as large as its content at the width it gets, and 250 is how much it minds to be larger. It sticks to that when the content changes by itself: more text is cut off. With `sizingOptions` set to `.intrinsicContentSize`, the views around make room.
- Hosted views do not take over the font, the color or other values of the SwiftUI views around their controller.
- **`safeAreaInsets`** say how much of a view the bars of the screen cover, wherever it is in the tree. `ignoresSafeArea` around a representable does not change them. Views in a scroll view have none.
- Hosted content keeps clear of them, which makes the hosting view that much larger.
- **`layoutMargins`** are 8 on every side, or 16 left and right and 0 above and below for the view of a view controller. The safe area comes on top. The guides for both follow.
- **Scroll views** add the safe area to `contentInset`, but only in directions in which there is something to scroll, and not with `.never`. When that part changes, `contentOffset` moves by as much, so content stays where it is on the screen and starts below the bar.
- **Presented controllers** look like the sheets, covers, alerts and dialogs of SwiftUI. `dismiss` closes what the controller presents, or else itself, and `@Environment(\.dismiss)` in hosted views does the same. `completion` is called when the animation is done.

## Evidence

Measured on 30 December 2026 on iOS 27.2 (iPhone 18 Pro). `Tests/Apps/Hosting.swift` and `Tests/Apps/ScreenEdges.swift` write down the same lines there as here. `HostingTests` checks them. `PresentingTests` checks that presented controllers open and close, not how they look: that is taken from SwiftUI.

## Open questions

- Whether setting `rootView` makes the views around ask again without `sizingOptions`.
- Safe areas of views that scroll below a bar.
- Transitions of an app's own between presented controllers, and containers such as `UINavigationController`.
