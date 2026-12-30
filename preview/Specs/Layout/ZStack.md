# How a ZStack sizes its views

## Behaviour

- The stack is as large as its views need together under the size it is offered. Only the views with the highest
  `layoutPriority` count.
- Every view is then offered exactly the size of the stack, also those that did not count. A shape behind a text in a
  scroll view is therefore as high as the text, not 10 points.

## Evidence

A `Layout` that prints its proposals, next to a 100 × 60 view, measured with Apple's SwiftUI on macOS 27.2:

| Offered to the stack | First offered to the view | Offered when placed |
| --- | --- | --- |
| 300 × nothing | 300 × nothing | 100 × 60 |
| 300 × 100 | 300 × 100 | 100 × 60 |
| 300 × nothing, the other has priority 1 | not asked | 100 × 60 |
| 300 × nothing, the view (40 × 40) has priority 1 | 300 × nothing | 40 × 40 |

## Open questions

- A `Spacer` in a `ZStack` does not make it wider on macOS. Whether iOS does the same is not measured.
