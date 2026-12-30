# Core Text

Measured on iOS 26.4.

## Behaviour

Heights are in shares of the font size.

- The system font has an ascent of 0.952, a descent of 0.241 and capitals of 0.705. Small letters are 0.526 high up to 17 pt and get lower until 28 pt, from where they are 0.508.
- A name that no font has gives Helvetica. So does text without a font, at 12 pt.
- A line is as high as its ascent, descent and leading, each rounded to whole points first.
- A line of a frame shows if its descent, not rounded, still fits into the box. Origins count from the corner of the path's box, not from the origin of the context.
- The suggested height ends below the last line's descent, rounded up to a whole point. The suggested width leaves out spaces at the end of lines.
- Paragraph styles: `lineSpacing` goes below each line and `paragraphSpacing` below each paragraph. A larger `lineHeightMultiple` adds its space above the line. `firstLineHeadIndent` makes the first line of each paragraph narrower, `headIndent` the others.
- With a minimum or maximum line height Core Text puts half of the difference above the text, rounded down. UIKit puts all of it there.
- Kerning is added after every letter, also after the last.
- Drawing a line moves the text position to its end.
- `boundingRect` and `size` of attributed strings are not rounded, and include spaces at the end of lines.

## Evidence

- `VALUE font.*`, `line.*` and `paragraph.*` in `Conformance/Recordings/iOS-26.4.txt`, from `Conformance/Platform/TypesettingValues.swift`.
- `Examples/Darkroom/Recordings/looks` shows a centered text of two styles in light and dark.
- Fonts besides Georgia and the system's, maximum heights, spaces at the end, and text positions were measured by a program that is not in this repository.

## Open questions

- Place and thickness of underlines, and units per em, differ by font. Ours are the same for all.
- Outlines of letters.
- Runs from right to left, and attachments.
