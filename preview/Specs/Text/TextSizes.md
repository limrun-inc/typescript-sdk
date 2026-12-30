# Text sizes

People choose one of twelve sizes in Settings, `xSmall` to `accessibility5`. `large` is the usual one. Measured on iOS 27.2.

## Behaviour

- A style has a size and a line height of its own at each step. `Runtime/SwiftUI/Text/TextSizes.swift` has the table.
- `Font.system(size:)` and `Font.custom(_:fixedSize:)` never change.
- `Font.custom(_:size:)` grows with `body`, and `relativeTo:` names another style. The result is rounded to whole points.
- `@ScaledMetric` and `UIFontMetrics` multiply a value by the line height of the style and divide it by the line height at `large`. The result is rounded to thirds of a point.
- `dynamicTypeSize(_:)` with a range moves a size outside of it to the nearest end.
- **Bordered buttons** leave 12 points on each side, and from `accessibility1` on 2 more for each step.
- **Text fields** with a rounded border are 8 points taller than their text, rounded up to a whole point, and at least 34.
- **Bars**: titles and buttons follow the size only between `large` and `xxLarge`. A large title follows it fully, and the labels of a tab bar not at all.
- **Lists**: a row is at least as tall as a line of `body` and 30 points, up to `xxxLarge`. Section headers grow with `headline`, footers with `footnote`, and the arrows at the end of a row with `body`. The column of icons is `body`'s share of 24 points wide, and icons stop growing at `xxxLarge`.
- From `accessibility1` on, rows with a label and a value (`LabeledContent`, menu pickers) put the value below the label. Outside of lists they do not.
- Segments of a picker keep their size.
- Switches keep 28 points and steppers 32 until their label is taller.
- Letters of a custom font take the height that the font itself gives.

## Evidence

A throwaway program on iOS 27.2 asked `UIFont.preferredFont`, `UIFontMetrics` and `UIHostingController.sizeThatFits` for all twelve sizes. `Tests/BrowserTests/TextSizeTests.swift` compares with its answers. Bars and lists: screenshots of two apps at ten sizes on the same iOS.

## Open questions

- The space around a large title. Ours leaves up to 8 points more below it than iOS at `accessibility3`.
- Rounding on devices with two pixels per point.
