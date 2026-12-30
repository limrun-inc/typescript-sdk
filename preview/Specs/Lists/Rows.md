# List rows

Measured on iOS 26.4.

## Behaviour

- Rows of plain and grouped lists are at least 52 pt high. Content has 15 pt above and below and 16 pt on the sides.
- Buttons behind a row are 72 pt wide and 44 pt high, with 10 pt around and between them. Their text is about 13 pt.
- The line between rows is 1 pt thick.
- What a row shows at its end takes room from the content: 10 pt and the text for a badge, 12 pt and the 10 pt wide arrow for a link, and one after the other for both.
- Between two sections of a grouped list there are 35.7 pt. If the first ends with a footer it is 23.3 pt, if the second begins with a header 27.7 pt, and with both 16.4 pt between the two.
- With compact section spacing there are 12 pt between two sections, or 16 pt before a header. With a spacing of its own, `v`, there are `v` pt, or `v + 10` pt before a header. The space between a header and its first row stays.
- With row spacing, the rows of a section are that far apart, each on a card of its own, with no line between them. Sections are as far apart as without it.
- The line below a row starts at the row's first text, also if that is in a button, a link or a menu. The text of a field does not count: without another text the line starts where the content does. `alignmentGuide` with `.listRowSeparatorLeading` or `.listRowSeparatorTrailing` anywhere in the row comes before that.
- A row's separator tint colours the line below it.
- Under a navigation bar with an inline title, the first section starts at 35 pt if it has no header.
- A row is a single button if what it holds is a button with the automatic style, or a navigation link. Buttons with other styles, such as plain or borderless, stay buttons of their own within the row.
- An inline picker in a form, outside a section, is a section of its own with its label as the header.

## Evidence

- Plain rows: `Examples/Tasks/Recordings/finish/start.ios.layout`. Grouped rows: `Examples/Gallery/Recordings/trips/list.ios.layout`.
- Buttons: `Examples/Tasks/Recordings/swipe/actions.ios.layout`. Picker: `editing.ios.layout` next to it.
- Sections: `Examples/Gallery/Recordings/settings/settings.ios.layout` and `Examples/Signup/Recordings/sign-up/start.ios.layout`. Buttons in rows: `Examples/Tasks/Recordings/finish/start.ios.layout`.

- Where lines start and end: measured on iOS 27.2 with 13 kinds of rows.
- Badges and arrows: measured on iOS 27.2, where a row 330 pt wide leaves 302.7 pt next to the badge “12”, 308 pt next to an arrow and 280.7 pt next to both.
- Spacing of sections and rows: measured on iOS 27.2 with spacings of 0, 5 and 30 pt, compact, and rows 8 pt apart.

## Open questions

- Section spacing after a footer. Whether a separator tint for one edge only colours another line.

- A 70 pt row shows an icon with a caption below (`Gallery/delete`). At which height that starts is not measured.
- An inline picker inside a section.
