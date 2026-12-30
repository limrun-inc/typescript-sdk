# Split views

Measured on iOS 27.2.

## Behaviour

Where the width class is regular, the columns stand next to each other:

- With two columns, the first is 320 pt wide. With three, the first is 280 pt and the second 340 pt, followed by a line 1 pt thick. The last one takes the rest.
- Two columns show on a tablet both ways. Three show on a tablet on its side. Upright, the first of three is hidden.
- The first column has a small title in the middle and the button that hides it at the end. When it is hidden, the next column has the button at its start.
- The other columns have large titles, except on a phone.
- On a phone, the first column starts beside the camera.

A list in the first column has rows without lines or cards, 16 pt from the sides, with 16 pt inside. The selected row is a capsule in the tint color with white text on a tablet, and a gray one on a phone. Its text is a bit bolder. On a tablet the column is `#E5EAEE`, and `#181E21` in dark mode. On a phone it looks like the rest of the screen.

A list in the second of three columns has the same margin, 8 pt inside its rows, lines between them, and a gray capsule behind the selected row.

Elsewhere the first column is a screen of its own, with a list of cards. Choosing a row opens the next column on top of it, and going back selects nothing.

## Evidence

`Devices/Recordings`: `split`, `folders` and `columns`.

## Open questions

- Widths that the app asks for, `prominentDetail` and `balanced` styles.
- On a tablet, the color next to the first column glows into it.
