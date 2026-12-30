# Matched geometry

Measured on iOS 27.2.

## Behaviour

- When a view with a match appears in the transaction in which the one with the same id goes, both move from the old place to the new one, and one fades into the other. Each is laid out for the size in between: corners keep their radius, and text wraps or gets shorter.
- A view with `isSource: false` takes the size and the place of the source. It moves with the animation of the change that gave it another id.

## Evidence

- `Player/now-playing`, recorded on iOS 26.4: the cover.
- Pictures of a slow linear animation on iOS 27.2, with a shape, a text and a tab marker.

## Open questions

- Several sources with one id at the same time.
- `matchedTransitionSource` and the zoom transition.
