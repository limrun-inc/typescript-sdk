# Prompts of text fields

- What the prompt's own `Text` says about color, font and weight shows, also where only a part of it says so. It is the same for `prompt:`, for a label that is a closure, and for vertical, secure and rounded fields.
- A part without a color has the placeholder's gray. The field's own `foregroundStyle` does not change that.
- `.secondary` in a prompt is dimmer than the placeholder itself.
- The field's `textCase`, `underline`, `strikethrough`, `bold`, font and alignment count for the prompt as well.
- A prompt is one line that ends in "…" where there is no more room, also in a vertical field.
- A prompt with a larger font makes a field of one line as tall as its letters (40.7 for `largeTitle`), or as a line of its style where that is less (72 for `body` at the largest text size), also once it has text, which stands in the middle then. `lineLimit(1)` does not change this. A vertical field is only as tall as its text.
- A smaller prompt stands in the middle of the line.

## Evidence

iOS 27.2 on an iPhone 18 Pro, one app with a field for each case, next to the same app in the browser. `Tests/Apps/Branding` keeps the red, the gray and the larger one.

## Open questions

- In a vertical field iOS puts a larger prompt too high and cuts it at the top, and a smaller one a little below the middle. Here the larger one starts at the top.
- `lineLimit(2...4)` makes an empty vertical field 42.3 pt tall on iOS, and `lineLimit(1)` 20.3 pt.
- How far down the levels of `.secondary` and `.tertiary` go in numbers.
