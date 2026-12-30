# Architecture

```
 user's Swift ──► Sources/PreviewCompiler ──► swiftc ──► app.wasm ──► browser
                  rewrites sources             ▲                       ▲
                                    Runtime (wasm)              Web/loader (fixed page)
```

| Folder | What it holds |
| --- | --- |
| `Sources/PreviewCompiler` | Reads a project (`Project/`), fetches its packages (`Packages/`), copies its files (`Resources/`), prepares its sources (`Rewriting/`), translates Metal shaders (`Shaders/`) and runs the compiler (`Building/`). See [Packages.md](Packages.md) |
| `Sources/PreviewServer` | Serves the preview on this machine, tells pages to reload, and passes on what the command line asks of them |
| `Sources/swiftui-web` | The command line |
| `Runtime/SwiftUI` | The SwiftUI module that apps link to |
| `Runtime/Components`, `Runtime/Layers`, `Runtime/Graphics` | What it is built on: see below |
| `Runtime/CHost` | The C declarations of what the runtime can call in the page |
| `Web` | The page, its loader and the symbols |
| `Specs`, `Conformance` | What SwiftUI does, and the cases that show it on iOS and here |
| `Examples` | Apps with scenarios and recordings: see [Scenarios.md](Scenarios.md) |
| `Sources/Scenarios`, `Sources/Videos` | Reading scenarios, and recording and comparing screens and animations |
| `Recorder` | Plays scenarios on an iOS simulator |
| `Tests` | Tests of the compiler, and of the examples in Chrome |

## The modules of the runtime

They are divided the way Apple divides its frameworks. Each one uses only those below it.

| Module | Like | What it knows |
| --- | --- | --- |
| `SwiftUI` | SwiftUI | Views, state, layout and environment. Turns views into layers and components |
| `Components` | UIKit | Native controls and surfaces: switches, sliders, tab bars, glass, scroll views, text input. Also touches and accessibility. Knows nothing of SwiftUI |
| `Layers` | Core Animation | A tree of layers, its animations, and the WebGPU renderer with its materials |
| `Graphics` | Core Graphics, Core Text | Colors, outlines, fills, and breaking text into lines |

A native look belongs in `Components`, even if only one view uses it: see [Components.md](Components.md). What all of iOS shares, like a new material or filter, belongs in `Layers`.

The lower modules declare everything `package`, so apps cannot see them. SwiftUI's own types win when names are the same: write `Components.Slider` for the other one.

## One render

`Graph/Session.swift` runs these steps when something changed, at most once per frame:

1. **Build.** Every view's `_build` returns `LayoutElement`s. Persistent state lives in `StateNode`s, found again by position or `id`.
2. **Lay out.** A parent proposes a size and the child answers through `measure`. Then `layout` gives each element its frame.
3. **Emit.** Elements describe themselves as `LayerSpec`s. A `ComponentElement` hands over the layer of a component instead.
4. **Commit.** `LayerTree` finds each spec's layer again by id and sets what is different. With an animation, the layer moves there on its own.

The whole tree is rebuilt each time. That keeps the code simple. [Benchmarks.md](Benchmarks.md) has what it costs in long lists.

Views of UIKit are kept between renders. `UIViewElement` turns them into layers, after `LayoutSolver` has placed them by their constraints. What `updateUIView` changes belongs to the render that called it, so it must not ask for another. Such code runs inside `_updatingViews`, and views report changes with `_viewChanged()` instead of `_invalidate()`.

Animations do not need a render. For every frame, `Renderer` works out where the layers are at that moment and draws them. It stops when nothing moves. A layer in which nothing moves remembers the area it covers (`Layer.rest`), so drawing, touches and screen readers pass by what is off the screen without looking inside. The exception is a view, modifier or shape with an `animatableData` of its own: `_BuildContext.animated` gives it the value of the moment, and the views are built again for every frame until it is there.

## After an edit

`serve` keeps what the compiler made of each file, so an edit compiles only the files it affects. On an app of 26,000 lines that takes about 3 seconds instead of 31. `build` compiles everything as one, which makes a smaller app.

A new build is a new app, so nothing in memory outlasts it. Right before the page loads it, `Graph/Kept.swift` writes down what people changed: `@State` that can be encoded or is a plain enum, the chosen tab, open screens and scroll positions. The next build puts a value back in the same place of a view with the same name. Of a model in `@State` or `@StateObject` it writes down the properties that are no longer what the code made. State that is still what the code says is not written down, so a new initial value in the code shows at once. The first touch ends it.

`Web/loader/place.js` keeps the text, and shows a picture of the old build until the new one has drawn.

## Drawing

Everything on the screen is drawn with WebGPU, in one canvas. There is no other way to draw: without WebGPU the page shows an error.

- `Renderer` turns the layers into rectangles, and the shaders work out what each pixel of a rectangle shows. Edges are computed, not made of triangles, so they are sharp at any size.
- A layer that fades as a whole, blends, or has a filter or mask is drawn into a texture of its own first.
- A material copies what is already drawn behind it, blurs it, and draws itself with the sharp and the blurred copy.
- The browser draws glyphs and symbols once, into an atlas. It also measures text, so that text is as wide as it is drawn.

Apps can also draw themselves. `Canvas` makes a list of shapes for one layer. Metal draws into a texture that a layer shows: see [Metal.md](Metal.md).

The page also holds an invisible element for everything with a meaning, which `SemanticTree` keeps up to date. Screen readers, keyboards and tests use it.

## The folders of the SwiftUI module

`Runtime/layers.txt` orders the folders of `Runtime/SwiftUI`. A folder uses only its own layer and those below, and `Scripts/check-layers.py` checks it. `Runtime/layer-exceptions.txt` lists what still breaks the rule. Two shared types cause most of it:

- `EnvironmentValues.Fields` holds values of many features in one struct. New features should declare an internal `EnvironmentKey` in their own folder.
- `Traits`, which views pass up to their container, is the same problem in the other direction.

Do not add to either.

## Why SwiftUI is one module

Apps import a single module named `SwiftUI`. Parts of Foundation are declared on WebAssembly but do not work, such as `Timer` and `RunLoop`. A declaration in the imported module itself wins over one it re-exports, so our replacements in `Platform/` must be in that same module. Optimizing it as a whole also keeps the output smaller. Folders and the layer check do the job that modules would.

Two files in one Swift module cannot share a name, even in different folders.

## Conventions

- `public` is for names that SwiftUI, Combine, UIKit or Foundation has. Public names of our own start with an underscore.
- A type ending in `Element` lays itself out and draws. The view that creates it has the plain name.
- An element's layer id is `node.id * 1024 + slot * 32 + box`. `LayoutElement.extra` makes ids for further boxes. Two elements of one node need different slots.
- `context.slot(n, …)` keeps a value for as long as the view exists. Numbers must be unique within one `_build`.
- Never keep state in a closure or an element, because both are new on every render.

## Tasks

There is one thread, and it may not block. `pump()` in `Host/MainLoop.swift` runs every task that is ready and then returns to the browser. Swift's executor sleeps when only timers are left, but also between ready tasks while a timer is waiting. So `pump` counts the tasks that become ready, and stops when the executor slept twice without a new one.

## Known limits of the design

- Core Foundation mistakes some Swift objects for its own when `Int` has 32 bits. `host_repair_foundation` in `chost.h` corrects its table of types at the start. Remove it when the Swift project has fixed this.
- Browsers decode images in their own time. An app that reads pixels of a file at once, in the same function, gets none.

- Foundation itself always formats as `en_001`. `Locale.current` is right, but code that formats without naming a locale, such as `date.formatted()`, does not use it.
