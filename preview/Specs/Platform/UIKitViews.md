# UIKit views inside SwiftUI

Measured on iOS 26.4.

## Behaviour

- Properties that `updateUIView` sets do not cause another update.
- A view that draws itself draws again when the appearance changes between light and dark. `updateUIView` is not called for that, unless it reads the color scheme.
- What a view draws ends at its edges.
- **Constraints**: the higher priority wins. A side that no constraint decides comes from the view's own size.
- **Labels** are as wide as their longest line after wrapping, also if a constraint would allow more. Their height follows from that width.
- **Size in SwiftUI's layout**: a view takes the space it is offered, with two limits for each axis. At a hugging priority of 750 or more it is never larger than its own size, and at a compression resistance of 750 or more never smaller. The usual priorities are 250 and 750, so a label grows but does not shrink. Switches, steppers and spinners hug on both axes; sliders, progress bars and segments only from top to bottom.
- With no size offered, as inside `fixedSize()` and along a `ScrollView`, a view takes its own size whatever its priorities are, and 0 if it has none.
- **Stack views** give what is left over to the view that hugs least, and take what is missing from the one that resists least. Hidden views take up no length, but the stack stays as wide as they are. With equal centering the middles are equally far apart. `fillProportionally` makes all, gaps included, longer by the same factor, and the last view takes what is left after that.
- `UIFont.boldSystemFont` is semibold.
- **`layoutGuide(for:)`** with `.bar(onEdge:extent:)` is a strip of that width at the left or right of the safe area.
- **Text fields** with a rounded border are 34 points tall at the usual size, and grow with bigger fonts. The border takes 7 points at each side and 2 above and below. A clear button takes 27 points on the right, a view on the left its own width.
- A text field asks its delegate before it changes, and still has the old text then.

## Evidence

- The sizes of text fields come from `intrinsicContentSize` and `textRect(forBounds:)` of UIKit in Mac Catalyst 27.2, for four borders and three font sizes.

- Stack views: `Tests/BrowserTests/StackViewTests.swift` has the frames that UIKit gives the same views in Mac Catalyst 27.2.
- `VALUE constraints.*` in `Conformance/Recordings/iOS-26.4.txt`, from `Conformance/Platform/ConstraintValues.swift`.
- `Examples/Darkroom/Recordings/looks/dark.ios.png` shows labels and a drawn view after the change to dark. An earlier version of that example took its colors in `updateUIView`, and they stayed light.

- Sizes in SwiftUI's layout: a throwaway app on iOS 27.2 offered 300 by 200 points to 34 views, at priorities 1, 250, 251, 500, 749, 750, 751 and 1000, and `UIViewRepresentable` without `sizeThatFits`.
- With no size offered: the same way, with labels, an image, a slider, a switch, a text field, a stack and plain views.
- `layoutGuide(for:)`: a throwaway app on iOS 27.2 with three views, one of them under the status bar.
- The sign-in button (30 points tall by itself, corners of 6) and the link card (201 by 53 with a title, 151 by 59 without) come from the same app.

## Open questions

- On iOS 27.2 the `intrinsicContentSize` of an image view with a symbol is as high as a line of text, and `alignmentRectInsets` say how far the image reaches past that. Here it is as high as the image: 18 instead of 20.3 points for a heart at 17 points.
- `cornerAdaptation` keeps `layoutGuide(for:)` clear of the screen's round corners: 18 points at each side for a view as large as an iPhone 18 Pro, and 8.7 for one of 60 points at its top. It has no effect here.
- Constraints that contradict each other at the same priority.
- Compression resistance and hugging between several labels in a row.
