# Tables of UIKit

Measured on iOS 27.2 with `Tests/Apps/Tables.swift` and `Tests/Apps/TableChanges.swift`, on a screen of 402 × 874 points.
All lengths are in points.

## Sections

A table asks for heights from its delegate first, then takes `rowHeight` and the like. `automaticDimension` in both means
the height that the content needs.

| | Plain | Grouped, inset grouped |
|---|---|---|
| Header with a title | 28, after 22 of space; label at 16, 4 down | 55.3 for the first, 38 for others; label at 16 (inset: 36), 28.7 and 11.7 down |
| No header | nothing | 17.7 |
| Footer with a title | 28, label at 16, 6 down | 30, label 7.7 down |
| No footer | nothing | 17.3 |
| After the last section | nothing | 20, or the footer view of the table |

- Header titles are semibold in size 17, footers in size 13, both in the color of secondary labels.
- A header of a plain table stays under the bars while its section is there, and the next section pushes it out.
- Rows of an inset grouped table are 16 away from both edges. Its sections have corners of 26.
- `tableHeaderView` and `tableFooterView` keep their height and are as wide as the table.

## Cells

- A row is 52 high, one with a subtitle 62. With a content configuration it is at least 53, and 73.3 with two texts and
  an image. SwiftUI's views in a cell have 15.5 above and below.
- `contentView` of a cell has margins of 15 above and below and 16 (inset: 20) at the sides.
- `textLabel` starts at 20 in all styles, and fills the row in the default style. The detail is at the end of the content
  (`value1`), below in size 15 (`subtitle`), or at 117 after a title that ends at 111, both in size 13 (`value2`).
- Texts of a content configuration start at 16 (inset: 20). A symbol is as large as text of size 22, has its middle at 28,
  and moves the text to 56.
- The content ends where an accessory starts: 30.3 before the end of the cell for a chevron, 44 for a checkmark, 62.3 for
  a detail button with a chevron, and 20 more than its width for a view of the app.
- The line below a cell is 1 pixel high. It starts at 20, or at the text if there is an image, and ends 16 (inset: 20)
  before the edge. With a `separatorInset` from the app it is exactly there, and `textLabel` starts there too, but not
  before 16. The last row of an inset grouped section has none, nor that of a plain section with a footer. Grouped
  sections have lines from edge to edge at both ends.
- While editing, a red button is at 21 and the content starts at 44.

## Touches

- A tap calls, in this order: `shouldHighlightRowAt`, `setHighlighted(true)`, `setHighlighted(false)`,
  `willSelectRowAt`, then `setSelected(false)` and `didDeselectRowAt` for the row before, `setSelected(true)` and
  `didSelectRowAt`. If the row may not be highlighted, nothing follows.
- The selected row is gray (209, 209, 214) and has no line.
- A row that is moved sideways shows its buttons: 43 high, as wide as their title in size 13 and 24 more, 10 apart and
  10 from the edge. The row is lighter (229, 229, 234), its end is round, and it moves by the width of all buttons and
  gaps, 83 for “Delete”. The selection ends.
- Without a configuration for the trailing end there is one “Delete” button for rows that can be edited. It calls
  `commit`.

## Changes

- What goes is named by its place before the updates, and what comes by its place after them. Rows that stay keep their
  cells.
- `beginUpdates` and `endUpdates` with nothing between them measure rows again.

## Open questions

- Which of the row animations looks like what. All rows fade.
- When exactly iOS asks whether a row may be highlighted if a finger starts to move at once.
- Handles for moving rows while editing.
