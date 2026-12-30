# The size of symbols

Measured on iOS 27.2. We draw other symbols than iOS (see [Docs/CleanRoom.md](../../Docs/CleanRoom.md)), so only their
sizes and places can agree.

## Behaviour

- Every symbol has a box of its own. SwiftUI lays it out in that box, rounded to thirds of a point, and `UIImage.size` says
  the same. The box grows with the font size.
- What is drawn stays 8% of the font size away from the top and bottom of the box, and 8 to 18% from its sides.
- A `resizable()` symbol is only as large as what is drawn, and that fills the frame it gets.
- Symbols that are a circle, or have one around them, take a box of 7/6 of the font size.
- The box of most symbols has its middle at half the height of capital letters. Stars, hearts and others are up to 6% of
  the font size higher or lower.
- `imageScale` makes it 0.79 or 1.29 times as large and leaves the middle where it was.
- Lines are 8% of the font size thick. The weight of the font changes that to 2.5% for ultra light, 4% for thin, 6.5% for light, 9.5% for medium, 11.5% for semibold, 13% for bold, 15% for heavy and 17.5% for black. They grow to both sides, so filled shapes grow too.
- The box grows with them: medium 2%, semibold 3.5%, bold 5%, black 9 to 11%. Light weights make it 1 to 3% smaller.

## Evidence

`Web/symbols/sizes.txt` has 1590 symbols by name: width, height and distance from the bottom of the box to the baseline, in
thirds of a point at a font size of 17, then the empty space at the left, top, right and bottom in hundredths of the font
size. `Scripts/symbol-sizes.swift` measures them.

The weights: lines of plus, circle, square, heart and trash counted in pixels at a font size of 200.

## Open questions

- Names that are not in the list take the size of their stand-in.
- How much heavier fonts change single symbols, which is between 2 and 9% for bold ones.
