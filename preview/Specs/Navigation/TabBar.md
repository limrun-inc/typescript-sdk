# Tab bar

Measured on iOS 26.4, on a screen 402 pt wide. Tablets and phones on their side: iOS 27.2.

## Behaviour

The bar is 62 pt high, 21 pt above the bottom edge and centered. The tabs are 54 pt high, inside a 4 pt margin.

- Up to four tabs are equally wide: the widest label plus 38.7 pt, but at least 94 pt.
- Five tabs have their own widths: the label plus 30.7 pt, but at least 74 pt.
- The width of a label is that of its semibold text, even while the tab is not selected and its text is thinner.
- Neighbours overlap by 8 pt. If all tabs together would be wider than 352 pt, they overlap more, equally, until they fit.

On a phone on its side the bar is 44 pt high and ends at the safe area. Icons stand beside the titles, which are 12 pt. A tab is 47 pt wider than its title, with 4 pt between tabs.

On a tablet the bar is at the top, in the middle, 44 pt high, and starts at the safe area. It has titles without icons, in 17 pt. A tab is 32 pt wider than its title. A navigation bar shares its row and shows no small title. Other content starts 64 pt below the safe area.

## Evidence

`tabs`, `tab` and `inline` in `Devices/Recordings`.

`Examples/Tabs/Recordings/count/*.ios.layout`, with two to five tabs, and `Examples/Gallery`, with three short labels.

## Open questions

- Other screen widths, five tabs with short labels only, and more than five tabs.
