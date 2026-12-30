# Collections of UIKit

Measured on iOS 27.2 with `Tests/Apps/Collections.swift` and apps like it, on a screen of 402 × 874 points.
All lengths are in points. Places are rounded to thirds of a point, which are the pixels of the screen.

## Flow layout

- Items are 50 × 50 with 10 between them and between lines, unless the app says otherwise.
- When all items have one size, they stand in columns: the room that is left goes between them, and the last line keeps
  the same gaps. A single column stands in the middle.
- When the delegate gives sizes, each full line is spread out on its own. A line of one item that is not the last has it in
  the middle. The last line starts at the left with the smallest gap.
- Items stand in the middle of the height of their line.
- Headers and footers are as wide as the collection, outside the insets of the section, and above cells (`zIndex` 10).
- A section without items keeps its insets, header and footer.
- Scrolling sideways swaps both directions.

## Compositional layout

- Fractions are of the room inside the insets of the section, and are cut to whole pixels.
- `contentInsets` of an item make its cell smaller but not its place.
- Headers and footers on a boundary stand above and below the vertical insets, inside the horizontal ones, and make the
  section longer.
- Flexible spacing shares what is left. An item alone in its line starts at the left.
- Items with an estimated size get the size that their cell needs, and lines break again by those sizes.
- A section that scrolls across rests where `orthogonalScrollingBehavior` says. With `groupPagingCentered` the first group
  starts in the middle of the screen.

## Lists

| | Plain | Grouped, inset grouped | Sidebar |
|---|---|---|---|
| Row | 52 | 52 | 44 |
| Header | 40.3, after 22 of space | 40.3 | 44 |
| Footer | 29.7 | 29.7 | 29.7 |
| Header or footer without content | 28 | 17.7 | |
| First section without a header | 0 | 35 | 0 |
| Between sections without headers | 0 | 35 | 10 |
| After the last section | 0 | 20 | 10 |

- Texts start 16 from the edge, 20 in inset groups, whose cells are 16 away from the edges.
- A row with a subtitle is 68.3 high, with the texts at 15 and 35.3.
- A bitmap needs 15 above and below. A symbol is part of the text and does not make the row higher.
- Accessories end at the margin with 8 between them: a chevron takes 14, a checkmark and an info button 24, a text or a
  view its own width. An accessory at the start takes 24 and moves the content, and takes the place of the indentation.
- The line below a row starts where its text starts and ends at the margin, 16 in plain lists.

## Choosing

- A tap says `shouldHighlight`, `didHighlight`, `didUnhighlight`, `shouldSelect`, `didDeselect` for the old item,
  `didSelect`, `performPrimaryAction`. When the first says no, nothing else follows.
- Tapping the chosen item deselects it and selects it again.

## Open questions

- Items with an estimated size close to what is left in the line sometimes start a new line on iOS though their real size
  fits. It depends on which cells were measured before.
- A delegate method that only a subclass of the delegate adds is found by its name on iOS. Swift does not see it here.
- Moving items by hand, outlines, headers for the whole layout and edge spacing were not measured.
