# Scene phases

## Rules

**Start**

1. `didFinishLaunching` is posted, then the app's body runs. The phase is `background`, and no view exists.
2. `onChange(of:initial:)` on a scene runs with `background` for both values.
3. The phase becomes `inactive`. Views appear now, so `onAppear` reads `inactive`. `willEnterForeground` is posted.
4. The phase becomes `active`, and `didBecomeActive` is posted.

**Leaving and coming back**

- Leaving: `inactive`, `willResignActive`, `background`, `didEnterBackground`.
- Coming back: `inactive`, then `active`.

**Previews**

- A `#Preview` starts `active`.

**State without a value**

- `@State private var x: Double` can be set in `init` with `x = 5`.
- `@State` makes its first value each time the view is made. `@StateObject` makes its object once.

## Evidence

- `Tests/Apps/Phases.swift` printed on an iPhone simulator with iOS 27.2: `launched`, `scene background background`, `scene background inactive`, `entering`, `view inactive`, `scene inactive active`, `became active`, `view inactive active`.
- Ours gives the same phases. `entering` comes after `view inactive`, and `became active` after the view's change.

## Open questions

- A hidden browser tab does not leave `active` yet.
- Several windows.
