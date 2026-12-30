# Colors of a navigation bar

Measured on iOS 27.2, iPhone 18 Pro, with a list of 40 rows, scrolled to its start and to its middle.

- `toolbarBackground(style, for: .navigationBar)` alone shows only while content is below the bar. With `.visible` it always shows.
- The color reaches from the top of the screen to the bottom of the bar, with a hard edge. A large title that is not scrolled away belongs to the bar, and the color covers it: the title is not to be seen. A material blurs it.
- A gradient shows as its first color.
- `toolbarColorScheme(.dark)` changes the small title, the buttons and their glass, and makes the color that of dark mode. A large title does not change. Without a color of its own, the bar is a dark bar material once content is below it.
- `.visible` and `.hidden` without a style made no difference.
- A tab bar keeps its glass, whatever color it is given.

## Open questions

- The status bar turns white over some colors (red, a dark bar) and stays black over others (orange, indigo).
- A bottom bar with a color.
