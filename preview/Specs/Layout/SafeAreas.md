# What a view hears of the safe area

`safeAreaInsets` of a `GeometryProxy` is the same in a `GeometryReader` and in `onGeometryChange`. A view that fills the screen behind padded content, on an iPhone 18 Pro:

| Around the view | Top | Bottom |
| --- | --- | --- |
| nothing | 62 | 34 |
| `ignoresSafeArea(.keyboard)`, also with `edges: .bottom` | 62 | 34 |
| `ignoresSafeArea(edges: .top)` | 0 | 34 |
| `ignoresSafeArea()`, `ignoresSafeArea(.container)` | 0 | 0 |

## Evidence

iOS 27.2. `Tests/Apps/Branding` prints these.

## Open questions

- What `visualEffect` hears. It gets the same insets here.
