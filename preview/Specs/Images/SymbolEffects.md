# Symbol effects

What `symbolEffect` and `contentTransition(.symbolEffect(.replace))` do to a symbol. Only symbols in the view change. Everything is around the middle of the symbol, and sizes are shares of its own.

## Behaviour

| Effect | One round |
| --- | --- |
| `bounce` | Grows to 1.25 in 0.14 s, shrinks to 0.905 in 0.23 s, and is back after 0.26 s more. `down`: 0.75, then 1.11 |
| `pulse` | Fades to 0.31 and back, like a cosine, in 1.85 s. The next round begins after 2 s |
| `breathe` | Fades to 0.31 and grows to 1.2 at the same time, and back, in 2.8 s. The next round begins after 3 s |
| `wiggle` | Goes right by 0.055 of the font size, then left by 0.039, right by 0.028, left by 0.028, and is back after 0.8 s |
| `rotate` | One turn in 1.8 s that begins fast and ends slowly. Half of it is done after 0.43 s |

With `value`, one round plays whenever the value changes. With `isActive`, `pulse` and `breathe` repeat.

Others go to another look and stay there while they are active:

- `scale.up` grows to 1.25, `scale.down` shrinks to 0.5, in 0.16 s.
- `disappear` fades out within 0.1 s while it shrinks a little. `appear` does the same when it is active.

`replace` shrinks the old symbol to half its size in 0.17 s. The new one takes its place at that size and grows in 0.25 s. Neither fades.

## Evidence

A film of `square.fill` at 60 points, in the slow motion of the simulator, on iOS 27.2.

## Open questions

- What an effect does when it is turned off in the middle of a round.
- `variableColor`, `byLayer` and other effects that treat the layers of a symbol one by one.
- Which way symbols wiggle that point somewhere.
- `speed` and pauses between rounds were taken from the documentation.
