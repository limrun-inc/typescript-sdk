# Controls that hold others, and empty screens

Measured on iOS 27.2. What iOS 26.4 shows is in the recordings of Shop and Tasks.

## Behaviour

- A disclosure group outside a list has a title in the tint color and an arrow in the primary color, 4 pt above and below. Its content is centered right below, stacked with the default spacing.
- A group box has 16 pt inside and corners of 8 pt. Its title, in the headline font, stands at the leading edge and makes the box as wide as it can be. Its content is centered. Without a title the box is as wide as its content.
- A control group is a capsule of 31 pt, as wide as it can be. All its buttons are equally wide and have footnote text in the primary color.
- A menu picker outside a list has 12 pt on the sides of its text and arrow and 7 pt above and below. It keeps the body font, whatever font is around it.
- A color well is 28 pt wide, with a ring of 3 pt and a gap of 2 pt.
- An unavailable view centers a symbol, 15 pt below it a bold title 2, 3 pt below that a subheadline and 26 pt below that the actions, 15 pt apart. It has 16 pt above and below and 32 pt on the sides.
- A divider in a grid makes the grid as wide as it can be. All columns grow by the same amount.

## Evidence

- Pictures of all of them with a border around each, and `UIHostingController.sizeThatFits`.
- Unavailable views: `Examples/Tasks/Recordings/empty/empty.ios.layout`.

## Open questions

- On iOS 27.2 an unavailable view has a symbol of 40 pt and texts in title 3. The preview follows iOS 26.4, like the recordings.
- An overlay on a list starts below the large title of the navigation bar (`Shop/empty-cart`: the center is at 512 pt). In the preview it starts below the bar. What it does while the list scrolls is not measured.
- A compact date picker is 16 pt wider than in the preview, and a graphical one 58 pt higher. A wheel date picker shows as a compact one.
