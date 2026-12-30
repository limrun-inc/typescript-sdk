# Charts

Measured on iOS 27.2 with `Tests/Apps/Charts.swift` and charts like it, by asking `ChartProxy` and the axis values.

## The room

- Labels are `caption2` in the secondary color. The plot leaves the width of the widest y label, rounded up, plus 4 points on the right, and 18 points below: a chart of 370 by 150 points with labels up to 60 has a plot of 351 by 132.
- A legend takes another 17.33 points below: 4 and the height of its text. Circles of 8 points, 5 to the name, 8 to the next entry. On the side it takes its own width and 8.
- Titles take their height and 8 points: the one of the x axis at the leading edge below, the one of the y axis at the trailing edge above.
- Lines are 0.5 points wide in the separator color. Those that go up are dashed, 2 points on and 2 off, and go on for 18 points between the labels.

## Values

- An axis of numbers always has zero in it, even for 100 to 104, unless the app says `includesZero: false`. It ends at the round values below and above.
- Steps are 1, 2 or 5 times a power of ten, or 25, 250 and so on. Steps are whole for whole numbers. Of the steps that give three or four gaps, the one with the smallest range is taken: 47 ends at 60 and not at 50, 61 ends at 75 and not at 80. If there is none, the smallest step with fewer gaps: 9 gives 0, 5, 10. The size of the chart does not matter.
- `desiredCount: 3` means two gaps, or one.
- With a range from the app, only the steps inside it show.
- Names share the plot in equal parts, with lines between them and the label in the middle.
- Dates do not get round ends. Dates with a unit take all of it: seven days are seven parts, and points are in their middle.
- Dates step by the first of these that gives at most 4.3 gaps: 1, 5, 15, 30 seconds and minutes; 1, 3, 6, 12 hours; 1, 2 days; 1, 2 weeks; 1, 2, 3, 6 months; 1, 2, 5, 10 years. Weeks start on the first weekday, months count from the first one.
- Days show as “Mar 1”, months as “Mar”, or “Mar 2026” if the axis is longer than a year.
- A label of a number or date starts 4 points after its line and ends before the next. At the end of the axis there is none.

## Marks

- Colors in order: blue, green, orange, purple, red, teal, yellow. Symbols: circle, cross, triangle, plus, square, asterisk, diamond. On a line the second is a square, and all are hollow.
- A bar takes 70 % of its part. With `position(by:)`, groups share those 70 %, and each bar takes 70 % of its share. Without a part, such as between numbers, it is 8 points.
- Bars have corners of 2 points where they end, and only the last one of a stack. Bars from one value to another have them on both sides.
- Bars and areas at the same value stack. Normalized ones go from 0 to 100.
- With names on the y axis, bars lie on their side. The names are on the lines between them, inside the plot, 4 points from the edge, and the top 17.33 points of each part stay free for them.
- Lines and rules are 2 points wide with round ends. Points are circles of 8 points.
- An annotation above a bar is 4 points from it.

## Open questions

- A chart with annotations sometimes gets a longer axis, to make room for them: 7 with a label above it ended at 10, not 8. The runtime does not do that.
- Which corners `cornerRadius` rounds. The runtime rounds all four.
- How long a finger has to rest before it selects. The runtime waits for 0.1 seconds.
- How a chart moves when its marks change.
