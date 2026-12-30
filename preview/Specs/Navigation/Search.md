# Searching

Measured on iOS 27.2, iPhone 18 Pro (402 × 874 pt), with a list of 40 rows in a `NavigationStack`. The field in a tab before anyone searches is from the iOS 26.4 recording of `Examples/Gallery`.

## Where the field is

| Where | Before | While someone searches |
| --- | --- | --- |
| A stack that is not in a tab | A glass capsule, 28 pt from the sides and the bottom, 48 pt high | The same place, with a 48 pt round close button 12 pt beside it. Above the keyboard: 8 pt from it and from the sides |
| A stack in a tab | iOS 26.4: a grey capsule below the large title, 44 pt high | A glass capsule in the place of the navigation bar, 44 pt high, 16 pt from the sides, with a round close button 10 pt beside it |

- The magnifying glass and the clear button have the color of a label, the prompt that of a secondary label.
- While someone searches, the title, the large title and the buttons of the bar are gone. Without a tab nothing takes their place: the content begins right below the status bar.
- The close button empties the field.

## Scopes

- They show once someone types. With `.onSearchPresentation` they show as soon as the search begins.
- One glass capsule, 36 pt high, 16 pt from the sides: right below the status bar without a tab, 10 pt below the field in a tab. The content moves down by 36 pt.
- All scopes are equally wide. A grey capsule 4.5 pt smaller on every side marks the chosen one.

## Suggestions

- They cover the content as a plain list on the plain background, from the start of the search on. With no suggestions the content shows.
- A suggestion with `searchCompletion` has the accent color and fills the whole row. Others look as they are and do nothing.
- A tap puts the completion into the field, keeps the keyboard, and hides the suggestions, even if the app still has some.

## Open questions

- On iOS 27.2 the field in a tab hides until someone pulls the list down. iOS 26.4 shows it, at least with a list that fits on the screen.
- Whether text that the app itself puts into the field brings up the scopes. On iOS 27.2 it did not.
- The field beside buttons in a bottom bar. It stays below the title here.
- The movement from below the title into the bar.
