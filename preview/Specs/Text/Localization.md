# Translated text

Measured on iOS 26.4, with an app in English and French whose development language is English.

## Behaviour

**Keys.** A string literal given to a view is a key. Values in it leave their type behind: `Int` and `Int64` `%lld`, `UInt` `%llu`, `Int32` `%d`, `Double` and `CGFloat` `%lf`, `Float` `%f`, and everything else, values with a `format:` included, `%@`. If there are values, a percent sign in the text is doubled. Without values the key is the text as it is: `100%`.

**Language.**

- In a view, `\.locale` of the environment decides both the language and the formats. That holds for buttons, toggles and labels too, and it wins over a locale set on a `LocalizedStringResource`.
- `String(localized:)`, `NSLocalizedString` and files follow the language of the app and never the environment. The `locale:` of `String(localized:)` changes formats, not the language.
- The app's language is the first of the person's languages that the app has. The region may differ: `fr_CA` gets French, `pt-PT` gets `pt-BR`. If none fits it is the development language.
- `Locale.current` is the app's language with the person's region: `en_DE` for a German with an app in English.

**What is shown.**

- A text the language does not have shows its key, even if the development language has a text for it.
- If the app lacks the language, the development language is shown, with the formats of the locale: `5.000 nights` for `de`.
- Values take the place that the translation gives them: `%2$lld` is the second one.
- Whole numbers are grouped, `5,000`. `Double` has six decimals, `1.500000`. Both follow the locale. Text made with `verbatim:` is not touched.
- Markdown counts in the translation, not in the key.

**Plurals.** The language of the text decides which form a number takes: 0 is `one` in French. A form `zero` is used for 0 in every language, also in English. `%arg` stands for the number of its own variable.

`NSLocalizedString` of an entry with plurals, given to `String(format:)` or `String.localizedStringWithFormat`, picks the right form as well.

## Evidence

- `Examples/Phrasebook/Recordings/languages/`: language from the environment, plurals, several values, changed order, Markdown, numbers, and texts, colors and files of a package.
- The other rules: an app that printed and showed each case, started in English, French and German. It is not kept.
- File formats: Apple's documentation of string catalogs, `.strings` and `.stringsdict`.

## Open questions

- `Text(date, format: .dateTime.month(.wide))` shows `Décembre` with a capital in French, where the same format elsewhere has `décembre`. When does it do that?
- Languages written from right to left.
- Variations by device and width, and `inflect: true` in languages other than English.
- What `AttributedString(localized:)` keeps of Markdown.
