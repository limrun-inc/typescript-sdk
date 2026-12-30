# Where lines end

Measured on iOS 27.2.

## Behaviour

- If the second of two lines would hold a single short word, the word before it moves down as well. "Ships within two" and "days." become "Ships within" and "two days."
- Short is up to 10 characters with punctuation, and up to about half the width.
- It holds for every paragraph on its own, and only for paragraphs of exactly two lines. With three or more, a word may stand alone.
- Words with a hyphen or a space that does not break stay alone, and so does an emoji.

## Evidence

- `Text.LayoutKey` for 180 paragraphs of 2 to 15 lines, and for 40 last words of 2 to 13 letters, each at up to 31 widths.
- `Examples/Shop/Recordings/buy/details.ios.png` shows it on iOS 26.4.

## Open questions

- The exact width up to which a word moves in very narrow texts. Words of 4 letters stayed at 40% of the width, those of 10 moved at 50%.
