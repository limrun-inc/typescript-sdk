# Prompts of text fields

- What the prompt's own `Text` says about color, font and weight shows, also where only a part of it says so. It is the same for `prompt:`, for a label that is a closure, and for vertical, secure and rounded fields.
- A part without a color has the placeholder's gray. The field's own `foregroundStyle` does not change that.
- `.secondary` in a prompt is dimmer than the placeholder itself.
- A prompt with a larger font makes an empty field taller.

## Evidence

iOS 27.2 on an iPhone 18 Pro, one app with a field for each case, next to the same app in the browser. `Tests/Apps/Branding` keeps the red, the gray and the larger one.

## Open questions

- Whether a field with a larger prompt keeps its height once it has text.
- How far down the levels of `.secondary` and `.tertiary` go in numbers.
