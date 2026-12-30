# Tablets and phones on their side

Measured on iOS 27.2: iPad Air 11-inch (820 × 1180 pt), iPhone 17 Pro (402 × 874 pt) and iPhone 17 Pro Max (440 × 956 pt).

## Behaviour

| | Top | Bottom | Sides | Width class | Height class |
| --- | --- | --- | --- | --- | --- |
| Tablet, both ways | 32 | 20 | 0 | regular | regular |
| Phone on its side | 0 | 20 | 62 | compact, regular on the largest phones | compact |

A color or a gradient that is a view of its own stays inside the safe area. Only a background reaches the edges.

On a tablet:

- The navigation bar starts at the safe area and is 54 pt high. Its buttons are 10 pt from the sides, large titles and grouped lists 20 pt, and the content of rows 20 pt more.

On a phone on its side:

- The navigation bar starts 24 pt below the top edge. Titles are always small.
- Buttons in the bar reach out beside the camera, to 38 pt from the edge of the screen.
- Lists scroll across the whole width, and their rows stay inside the safe area.

On every device:

- A pushed screen that does not say how large its title is has a title like the screen below it.
- Text in a button of the navigation bar has 16 pt at its sides, inside the glass. Text that is no button has 4 pt.
- The content of a row that opens a screen ends 22 pt before the end of the row's content area, where the arrow is.
- A grouped list without a header starts right below a large title, and 10 pt below a search field.

## Evidence

`Devices/Recordings`: `plain`, `nav`, `pushed`, `deeper`, `form`, `scroll`, `bare`, `gradient` and `barenav`. `Scripts/record-devices.sh` makes them.

## Open questions

- Two apps side by side and app windows on a tablet, the keyboard, and phones with a home button on their side.
- On phones 402 pt wide, iOS 27.2 indents the rows of grouped lists by 20 pt, iOS 26.4 by 16 pt.
