# Text views

## Behaviour

- **`UITextView`** is a scroll view with its text inside. Around the text are 8 points above and below and, by `lineFragmentPadding`, 5 left and right. With `isScrollEnabled` off it has a size of its own: the widest row and the rows' height, with those margins.
- **Rows** can have different heights. The caret at a letter is as high as the font there, 2 points wide, and starts one point left of the letter. A line break at the end begins a new, empty row.
- **Typing** asks the delegate first, with the range and the new text, then changes the text, then calls `textViewDidChangeSelection`, then `textViewDidChange`. If the delegate refuses, nothing changes. `insertText`, `deleteBackward` and `replace(_:withText:)` do not ask, but report the change.
- Setting `text` moves the selection to the end and reports only that. Setting `selectedRange` reports it. If `textStorage` loses letters below the caret, the caret moves to the end without a report.
- **New letters** look like the one before them, or as `typingAttributes` say. Setting `font` or `textColor` changes the whole text.
- **`textStorage`** changes the text and its looks in place. Neither calls the delegate.
- A paragraph style with a head indent moves the rows after the first, and one with a first-line indent the first.

## Evidence

Measured on 30 December 2026 on iOS 27.2 (iPhone 18 Pro). `Tests/Apps/Writing.swift` writes down the same lines there as here, and `WritingTests` checks them. Places agree within 0.2 points.

## Open questions

- `scrollRangeToVisible` right after a change of the text scrolls at once here, and not yet on iOS.
- Pictures inside the text, lists by `NSTextList`, and TextKit's layout managers.
- The menu for selected text, and `inputAccessoryView`.
