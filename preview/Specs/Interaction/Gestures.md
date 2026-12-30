# How gestures go together

## Behaviour

- `@GestureState` goes back to its first value at once when the gesture is over, without an animation, unless `resetTransaction` has one.
- `sequenced(before:)`: a long press reports `.first(true)` when the finger lands. When it has lasted long enough, the sequence reports `.second(true, nil)`, and from then on the second gesture reports `.second(true, value)`. If the finger lifts before the second gesture begins, `onEnded` is not called.
- `exclusively(before:)` with a double and a single tap calls one of them.
- Of two views with a gesture, the inner one gets the touch. With `highPriorityGesture` on the outer one, that one gets it.
- With `simultaneousGesture` on the outer view both get it, the outer one first. This is also so around a button.
- `DragGesture`, `SpatialTapGesture` and `onTapGesture` give places in the space they are asked for: the view, the screen or a named one.
- `MagnifyGesture` and `RotateGesture` begin at the middle of the two fingers. The scale is their distance divided by the one when they landed. The angle is also counted from there. It grows clockwise and goes on past half a turn.
- Both begin after a small change: a scale of 0.01 and an angle of 1 degree, unless the app says otherwise.

## Evidence

Measured on 30 December 2026 on iOS 27.2 (iPhone 18 Pro) with an app that writes down what its gestures report:

| Done | Reported |
| --- | --- |
| Drag by 89 pt, lift | the state goes from 79.3 to 0 within two frames, not along a curve |
| Press for 0.7 s, then drag | `first(true)`, `second(true, nil)`, `second(true, drag)` three times, ended |
| Press for 0.9 s, lift | `first(true)`, `second(true, nil)`, not ended |
| Tap a view in a view with a high priority gesture | the outer one |
| Tap a button in a view with a simultaneous gesture | the outer one, then the button |
| Tap a view in a view, both with a usual gesture | the inner one |
| Two fingers 80 px apart, then 100, 140, 184 and 215 px, the last two turned by 12.5 and 21.8 degrees | scales of 1.25, 1.75, 2.30 and 2.68, angles of 12.5 and 21.7 |

`Tests/Apps/Gestures.swift` has the same gestures, and `GestureTests` checks them in Chrome.

## Open questions

- The velocities, which only have the right size here.
- After the drag, one value of -10 came between 79.3 and 0. We do not know why.
- Two fingers on different views, and a third finger.
- A tap on a view with a double tap waits for the second one here. How long iOS waits is not measured.
