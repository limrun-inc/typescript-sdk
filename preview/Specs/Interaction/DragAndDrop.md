# Drag and drop

## Behaviour

- A view with `draggable` or `onDrag` lifts after a finger has held it for a third of a second. The app is asked for what is dragged at that moment, and a button that was pressed no longer is.
- The lifted view grows by a tenth over about a quarter of a second, but by no more than 13 points in width. It gets a soft shadow, and a plate behind it in the color of the background.
- It follows the finger once that has moved by about 10 points. The app's own `preview` takes its place then, held by its middle. While it is on its way, 80% of it is opaque. The view itself stays where it is.
- If the finger stays where it is, the view's context menu opens instead.
- In a list, the whole row is lifted and not only the view. The row in the list fades to half.
- Over a view that takes the thing, a green circle with a plus grows on the top right corner of what is dragged. With a `DropProposal` that says `move` there is none.
- `isTargeted` gets true when the finger enters, and false when it leaves or lets go, before `action` runs. `action` gets the place in the view's own coordinates. An `action` that returns false looks no different.
- What is let go over such a view shrinks to a third and fades within 0.4 s. What is let go elsewhere flies back to where it came from. The app's own preview grows by half and fades instead.
- With `dropDestination` on a `ForEach` in a list, a gap as high as a row opens in front of the row under the finger. It stays there while the finger is over it. What is dropped goes into the gap.

## Evidence

Measured on 30 December 2026 on iOS 27.2 (iPhone 18 Pro), from films of an app that writes down each call. A text of 76 by 52 pt became 84 pt wide, a text of 98 pt became 108 pt and a row of 368 pt became 381 pt. The gap was 52 pt high. `Tests/Apps/DragAndDrop.swift` has the same kinds of views, and `DragAndDropTests` checks them in Chrome.

## Open questions

- A list scrolls when the finger comes near its edge. How fast was not measured.
- Things of the app's own types go only to views that take that very type. iOS would also convert them, as their `transferRepresentation` says.
- How long a finger has to stay for the menu of a view that can also be dragged. About a second was seen.
- What a proposal of `forbidden` looks like, more than one thing at a time, and `contentShape(.dragPreview, …)`.
- Whether iOS 26.4 has the same numbers.
