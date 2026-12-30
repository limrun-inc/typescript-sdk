# Components

`Runtime/Components` holds iOS's own controls and surfaces, drawn with [layers](Architecture.md#the-modules-of-the-runtime). They are to our SwiftUI what UIKit is to Apple's: they know how a switch looks, moves and reacts, and nothing about views, bindings or environments. A second framework could use them as they are.

| Folder | What is there |
| --- | --- |
| `Bars` | `TabBar` |
| `Controls` | `Switch`, `Slider`, `Stepper`, `SegmentedControl`, `WheelPicker`, `ProgressBar`, `ActivityIndicator`, `PageControl`, `PagePicker` |
| `Surfaces` | `GlassPanel` for toolbar buttons, menus, alerts and sheets; `LiquidKnob` for what a finger moves; `SystemGlass` with the system's kinds of glass |
| `Scrolling` | `ScrollView`, and `ScrollMotion` for gliding and bouncing |
| `Text` | `TextInput`; `RollingText` for numbers that change |
| `Interaction` | `Window`, which gives touches to a `Responder` and its `Recognizer`s |
| `Accessibility` | `Semantics`, which every component has, and `SemanticTree` |

## Add one

Write its spec first: see [CleanRoom.md](CleanRoom.md).

**1. The component**, in the folder of its kind. This one shows dots, and a tap chooses the next:

```swift
import Foundation
import Graphics
import Layers

/// Counts steps.
@MainActor package final class StepDots: Component {
    package var count = 0, current = 0, changed: (Int) -> Void = { _ in }
    private var dots: [Layer] = []

    override package init() {
        super.init()
        responder.setRecognizers([
            .tap { [weak self] in
                guard let self, current + 1 < count else { return }
                changed(current + 1)
            }
        ])
    }
    override package func sizeThatFits(width: CGFloat?, height: CGFloat?) -> CGSize {
        CGSize(width: CGFloat(count) * 17, height: 26)
    }
    override package func layout(_ timing: Timing?) {
        while dots.count < count { dots.append(Layer()) }
        layer.setSublayers(Array(dots.prefix(count)))
        for (i, dot) in dots.prefix(count).enumerated() {
            dot.update(timing) {
                $0.frame = CGRect(x: CGFloat(i) * 17 + 4.5, y: 9, width: 8, height: 8)
                $0.contents = .fill(.ellipse, .color(appearance.pick(.label).faded(i == current ? 1 : 0.3)))
            }
        }
        layer.touchability = appearance.isEnabled ? .solid : .off
        responder.semantics = Semantics(.button, label: label)
    }
}
```

**2. The view** that puts it into a layout, in `Runtime/SwiftUI`:

```swift
public var body: some View {
    Built { c in
        [
            ComponentElement(c) {
                Components.StepDots()
            } _: { dots in
                dots.count = count
                dots.current = selection.wrappedValue
                dots.changed = { selection.wrappedValue = $0 }
            }
        ]
    }
}
```

The first closure runs once. The component then lives as long as the view, so it may keep state such as what a finger is doing. The second runs for every render, and `layout` after it.

Views can go into a component, like the labels of a tab bar. Pass them as the second argument of `ComponentElement`, return a layer for each from `host(_:)`, and set the element's `place` to say where each one goes.

**3. A scenario** that uses it, recorded on iOS: see [Scenarios.md](Scenarios.md).

## Rules

- `layout` sets every property from the state, each time. Setting a layer to what it already is costs nothing and does not disturb an animation.
- `timing` is the animation of the app's change, or nil. Animate with it. Some controls move even if the app does not ask for it, as a switch does: they remember what they last showed and choose a timing of their own.
- Take colors from `SystemColor` through `appearance.pick`, and glass from `SystemGlass`. Then a better measurement improves every component.
- Decorations need `touchability = .off`, or they take touches that belong to the control.
- Depend on `LayerClock.now` for time and on nothing random. Recordings must come out the same every time.
- For something that moves on its own, set `layer.onFrame`. Return `.idle` if it never ends, as a spinner does, so that tests do not wait for it.
