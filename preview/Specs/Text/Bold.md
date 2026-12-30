# Bold text

Measured on iOS 27.2, by the width of a text in every weight.

## Behaviour

- `bold()` is not the weight bold. Text in the styles large title, title and title 2 gets bold. All other styles get semibold, whatever weight they had, and so does a headline, which is semibold already.
- With `Font.system(size:)`, a regular font gets semibold. A font with another weight keeps it.
- `fontWeight(.bold)` and `Font.weight(.bold)` are always bold.
- Of `bold()` and `fontWeight(_:)` on a view, the inner one counts. On a font, the later one.
- Strong text in Markdown and in an `AttributedString` is as heavy as with `bold()`.
- Serif and rounded fonts do the same.

## Evidence

- "Reykjavik weekend" in all text styles, and in nine weights at 17 and 22 pt, with `bold()` on the text, on the font and on the view around it.

## Open questions

- Fonts of the app. The preview uses their bold weight.
