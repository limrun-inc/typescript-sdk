# Contributing

Read [the clean-room rules](Docs/CleanRoom.md) first. They decide what you may look at before you write code here. [Docs/Architecture.md](Docs/Architecture.md) explains how the parts fit together.

## Set up

You need a Mac with Xcode and Chrome.

```bash
Scripts/setup.sh
```

```bash
Scripts/test.sh
```

`Scripts/test.sh` builds everything first. Pass a filter to run some tests, for example `Scripts/test.sh GalleryTests`.

## Find your way

| Folder | What is there |
| --- | --- |
| `Sources/PreviewCompiler` | Reads projects and packages, rewrites sources, translates shaders, runs the Swift compiler |
| `Sources/PreviewServer`, `Sources/swiftui-web` | The server that rebuilds and reloads, and the command |
| `Runtime/` | What runs in the browser: `Graphics`, `Layers`, `Components` and `SwiftUI`, from bottom to top. Apple's other frameworks are in `Runtime/SwiftUI/Platform` |
| `Web/` | The page and its loader |
| `Specs/` | How iOS behaves, with evidence and open questions. Much of the runtime has no spec yet |
| `Conformance/`, `Examples/`, `Recorder/`, `Tests/` | What is compared with iOS, and how |

## Add or fix a view or modifier

1. Find it in [Docs/Support.md](Docs/Support.md).
2. Write or extend its spec in `Specs/`: see [Specs/README.md](Specs/README.md).
3. Add cases to `Conformance/`. Boot a simulator and record them on iOS:

   ```bash
   Scripts/record-conformance.sh <device id>
   ```

4. Implement it in the folder of its feature in `Runtime/SwiftUI/`. A native control or surface goes in `Runtime/Components/`: see [Docs/Components.md](Docs/Components.md). If it is in `Unsupported/`, move it out. That also ends the warning.
5. Add it to an example app with a scenario that uses it: see [Docs/Scenarios.md](Docs/Scenarios.md).
6. If it no longer differs from iOS, remove it from `Conformance/KnownDifferences.txt`.

Leave steps 4 to 6 for a second pull request.

A modifier we accept but do not implement belongs in `Runtime/SwiftUI/Unsupported/` and calls `ignored()`, so people get a warning. Use `NoVisibleEffect.swift` only when doing nothing is right in a preview.

## Before you push

```bash
Scripts/check.sh
```

It formats the code, updates `Docs/Support.md` and checks the layers. Commit what it changes.

## Try it by hand

```bash
Scripts/start.sh Examples/Gallery/Gallery
```

After a change to `Runtime/`, run `Scripts/build.sh` in another terminal. The page reloads by itself. Set `SWIFTUI_WEB_SYMBOLS=1` to see function names when the app crashes.
