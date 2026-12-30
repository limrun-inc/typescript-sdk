# What stands in toolbars

## Behaviour

- **Icons** in a bar have the large image scale, also those in the middle of it. Texts are medium body text.
- **Neighbours share one piece of glass**, texts and icons alike. Between two items are 16 pt, each has 7 pt beside its text or icon, and the glass reaches 4 pt further. It is 44 pt high.
- **An item alone** has at least 36 pt, so an icon stands in a circle of 44 pt. A text that is a button has 12 pt on its sides, one that is not has none.
- **The bar at the bottom** has glass of 48 pt that reaches 5 pt around its items. Between two are 14 pt, beside them 8 pt, or 11 pt beside a text alone, and an item alone has at least 38 pt. The bar keeps 28 pt from the edges of the screen. Without a spacer, everything stands in its middle.
- **These have glass of their own**, 12 pt from the next one: what `ToolbarSpacer` parts, a prominent button, and an item whose shared background is hidden, which has no glass at all.
- At the top, a flexible `ToolbarSpacer` does the same as a fixed one.
- **A prominent button** fills its glass with the tint color. Its text or icon is white, and the text semibold. When it is disabled it looks like any other disabled button, in glass of its own.
- **Order**: items for canceling come after the others at the leading edge, those for confirming after the others at the trailing edge.
- **An item for confirming** has semibold text and shares its glass. With an icon instead of a text it is a prominent button.
- **A button with the role** `confirm` is prominent wherever it is in the bar. One that destroys has the color of the others.

## Evidence

Read on 30 December 2026 on iOS 27.2 (iPhone 18 Pro) from the frames that accessibility reports and from pictures, of 20 bars with buttons, texts, menus and spacers. `ToolbarTests` checks the places. The larger icons, the semibold "Save" and its plain glass are also in the recordings of Shop, Gallery and Tasks, which show iOS 26.4.

## Open questions

- Buttons in an `HStack` inside one item: they are 2 pt further apart than in the preview.
- `.glass` and `.bordered` buttons in a bar.
- How much of the screen a bottom bar takes from the content above it.
