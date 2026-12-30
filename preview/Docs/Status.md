# What works and what does not

As of 30 December 2026. This is an early project: it began in December 2026 and has no release yet. Everything below was tried on a Mac with Xcode 27.1 and Chrome.

## What works

- **SwiftUI**: 101 views and 250 modifiers, with state, navigation, search with suggestions and scopes, scrolling that snaps and reports what it does, lists, forms, sheets, gestures, drag and drop, animations, numbers that roll, symbol effects, opening and saving files, canvases with text, images, layers and filters, materials and Liquid Glass. [Support.md](Support.md) has the list. It also names 43 modifiers that are accepted but ignored, each with a warning.
- **Swift packages, files and strings** in several languages: see [Packages.md](Packages.md). [Nuke](https://github.com/kean/Nuke), [Kingfisher](https://github.com/onevcat/Kingfisher) and [MarkdownUI](https://github.com/gonzalezreal/swift-markdown-ui) were tried by hand and work. No test covers them.
- **Metal** and SwiftUI's shader effects, with shaders translated to WebGPU's language: see [Metal.md](Metal.md).
- **Other frameworks**, as far as this table says:

| Framework | What works | What does not |
| --- | --- | --- |
| Foundation, Combine, Observation | Most of what apps use, with `URLSession` and its web sockets, `URLProtocol` for sample answers, `UserDefaults` that stay after a reload, `XMLParser` and `Timer`. Schedulers, subscribers and publishers of an app's own | What an app writes to files is gone after a reload |
| UIKit | `UIView`, labels, images, buttons, text views with styled text, text fields, switches, sliders, segments, page dots, stack views, scroll views that scroll and zoom, tables with their cells, swipe actions, editing and snapshots, collections with flow, compositional, list and own layouts, gestures and constraints inside `UIViewRepresentable`; SwiftUI in `UIHostingController` between UIKit's views, view controllers in others, safe areas and margins; navigation controllers with their bar buttons, menus, large titles and searches, tab bar and page view controllers; `present`, alerts and action sheets; blur effects; `UIImage` and drawing | Pickers for dates and choices, most other view controllers, outlines and moving items by hand in collections |
| SwiftData | Models, relations, queries, predicates, unique values, cascades and rollback: see [Specs/Platform/SwiftData.md](../Specs/Platform/SwiftData.md) | What an app stores is gone after a reload. No migrations or history |
| Core Data | Model files with the classes that Xcode generates, relations, `@FetchRequest`, sections, predicates, background and child contexts, batch requests, `NSFetchedResultsController`: see [Specs/Platform/CoreData.md](../Specs/Platform/CoreData.md) | What an app stores is gone after a reload. No migrations, and nothing goes to iCloud. |
| WebKit | `WKWebView` with pages an app brings along, messages between the page and the app, and its scripts | Custom URL schemes for images and files, blocking rules, proxies |
| ImageIO | Reading what the browser can decode, thumbnails, properties, animated images; writing PNG and JPEG | Writing other types |
| Photos, PhotosUI | Picking photos, through the browser's file picker | The photo library, live photos, films |
| Core Text | Measuring, breaking and drawing text | Outlines of letters |
| Core Graphics | Bitmaps, paths, gradients and images | PDFs. Display P3 is treated as sRGB |
| Core Image | Blur, sepia, color controls, exposure, gamma, invert, edges, vignette, unsharp mask, pixellate, crystallize, the photo effects mono, noir and tonal, compositing, QR codes | All other filters. They return nil, with a warning |
| Core Animation | Layers inside layers, masks, `CAGradientLayer`, `CAShapeLayer`, particles, `CADisplayLink`; animations of opacity, corners and how much of a line shows | Other animations of layers, particles that give off particles |
| CryptoKit | Hashes, and keys, ciphers and signatures from Apple's open source [swift-crypto](https://github.com/apple/swift-crypto) | The Secure Enclave |
| AVKit, AVFoundation | `VideoPlayer`, `AVPlayer`, `AVPlayerLayer` and `AVAudioPlayer`, for films and sounds that the browser can play; speech with the browser's voices | The camera and code scanners: an app hears that there is none. The microphone, editing, sound engines. A film has the browser's controls |
| Charts | `Chart` with bars, lines, areas, points, rules, rectangles and sectors, stacks, legends, axes, annotations and selection: see [Specs/Drawing/Charts.md](../Specs/Drawing/Charts.md) | Charts that scroll, logarithmic scales, functions, 3D |
| Speech, VideoToolbox | Apps with these compile, and hear that speech is not recognized and that no decoder is there | All of the work itself |
| MapKit | `Map` and `MKMapView` with markers, annotations, lines, circles and a camera: see [Specs/Platform/Maps.md](../Specs/Platform/Maps.md) | Streets and names: places show on a plain grid. A search finds nothing and throws. No directions |
| AuthenticationServices | `SignInWithAppleButton` and the requests behind it, which answer as if the person closed the sheet | Apple's logo on the button, web sign-in sessions |
| LinkPresentation | A card with a link's title and site | Pictures of the page, and titles of sites that do not let other pages read them |
| StoreKit | Apps build, and find no products. Apple's store views say so | Buying |
| TipKit | `TipView`, until the app starts again | Rules, how often a tip shows, and tips that point at something |
| App Intents | Intents behind the app's own buttons | Siri, Shortcuts and widgets |
| HealthKit, Core Motion, EventKit, ActivityKit, Vision, Foundation Models, CloudKit, Core Spotlight, Watch Connectivity, Translation | Apps build and get the answer of a device that cannot do it: no sensors, no access, nothing found, no model | The real thing. Try that on a simulator or an iPhone |
| WidgetKit, MobileCoreServices | Reloading widgets, which does nothing | Widgets |
| Core Location | Coordinates and distances | Nobody shares a location: whoever asks is turned down |
| Network, Accelerate | Enough for packages to build | |

## Apps that run

On 30 December 2026, 51 open source apps were built without changing their code. 28 build. 26 of those start and show their first screen; only some were used further. No test covers them.

- They start: [strength-training](https://github.com/danielkuhlwein/strength-training), [PeakFit](https://github.com/heyjaywilson/peakfit), [Bean Juice](https://github.com/NiftyTreeStudios/Bean-Juice), [Go Cycling](https://github.com/AnthonyH93/GoCycling), [RepBuddy](https://github.com/julianworden/RepBuddy), [HackerNews](https://github.com/matteom/HackerNews), [SwiftUISampleApp](https://github.com/igorkulman/SwiftUISampleApp), [Wordle-Guesser](https://github.com/kieranb662/Wordle-Guesser), [SwiftUI-Kit](https://github.com/jordansinger/SwiftUI-Kit), [ToDoAppCoreData](https://github.com/watery-desert/ToDoAppCoreData), [calendar-widget](https://github.com/simonberner/calendar-widget), [amazing-recipes](https://github.com/igorsilvadev/amazing-recipes), two samples of Core Data ([one](https://github.com/AlmightyBeaver/Dynamic-Predicate-CoreData-SwiftUI), [two](https://github.com/shufflingB/swiftui-core-data-with-model)), the examples of [SwiftUIPager](https://github.com/fermoya/SwiftUIPager), [WaterfallGrid](https://github.com/paololeonardi/WaterfallGrid) and [ScalingHeaderScrollView](https://github.com/exyte/ScalingHeaderScrollView), and nine apps from [ivanvorobei/SwiftUI](https://github.com/ivanvorobei/SwiftUI).
- They build but stop at once: [Pow](https://github.com/EmergeTools/Pow)'s example, because `Int` has 32 bits here, and one app that casts a view controller to a type it does not have.
- The other 23 need a framework that is missing (such as PencilKit, WeatherKit or Family Controls), libraries that do not build for the web (Firebase, SQLite), more of UIKit, or do not build with Xcode either.
- Tried by hand before that: [MovieSwiftUI](https://github.com/Dimillian/MovieSwiftUI), [SwiftUI-Animations](https://github.com/Shubham0812/SwiftUI-Animations), [SwiftUI-2048](https://github.com/unixzii/SwiftUI-2048), [PopupView](https://github.com/exyte/PopupView)'s example, [ChartView](https://github.com/AppPear/ChartView)'s showcase and two chats from [SwiftUI-Architectures](https://github.com/QuickBirdEng/SwiftUI-Architectures). [reddit-swiftui](https://github.com/carson-katri/reddit-swiftui) and [clean-architecture-swiftui](https://github.com/nalexn/clean-architecture-swiftui) start, but the browser blocks the servers they read from. [Jinxiansen/SwiftUI](https://github.com/Jinxiansen/SwiftUI) does not build.

## meh

[meh](https://github.com/dcramer/meh)'s iPhone app, as of 30 December 2026 (`92b913d`), builds and runs without a change to its code: 113 files with SwiftUI and much of UIKit. Its core is written in Rust and does not run here, so `--stand-ins` replaces it and the speech package, and it shows its demo data. The list, a conversation, its menu, selecting text and writing an answer were tried by hand. No test covers it.

## What does not work

- Any framework not named here or in `SourceRewriter.ours`, such as SceneKit, PencilKit, WeatherKit or Compression. An app that imports one does not build. For that reason Lottie does not work. `--stand-ins FOLDER` names a Swift package of your own whose targets take the place of modules that cannot run on the web.
- Packages with macros, Objective-C, build plugins or compiled frameworks, and apps that start from `main.swift`.
- SF Symbols are licensed for Apple platforms only, so [Framework7 Icons](https://framework7.io/icons/) (MIT) stand in for them. They take the same room as on iOS, but some look a little different.
- Text uses the fonts of the computer that shows the page. It matches iOS on a Mac. Elsewhere it is not measured.
- Network calls follow the browser's cross-origin rules.
- Browsers decode images in their own time, so an app that reads the pixels of a file at once may get none. A warning says so.
- `Int` has 32 bits in WebAssembly, so numbers over about two billion need `Int64` or `Double`.
- After an edit, `@State` and the models in `@State` and `@StateObject` keep numbers, texts and structs with their arrays, and open sheets stay open. `info` names what could not be kept, such as an enum with a value inside. Objects inside models, shared ones (`static let shared`) and running timers start again.
- No app windows or two apps side by side on an iPad.
- Every app is at least 33 MB of wasm, 10 MB with gzip and 7 MB with brotli: see [Benchmarks.md](Benchmarks.md). Dates, numbers and names in languages other than English load when the app first needs them.
- The whole view tree is rebuilt for every change, so a change in a list of 1,000 rows takes about 65 ms.

## How close it is to iOS

- `Conformance/` lays out the same views on iOS 26.4 and in the browser. 147 of 160 frames are within 1 pt, and `Conformance/KnownDifferences.txt` lists the rest. It also asks the frameworks around SwiftUI 85 questions, and all answers agree.
- `Examples/` holds thirteen apps with 29 scenarios, which tests use like a person would, on iOS and in Chrome. They compare 68 pictures and 28 videos of animations at 120 frames per second. [Parity.md](Parity.md) lists how close each is, the worst first.

## What comes next

1. The worst scores in [Parity.md](Parity.md): the Weather app, and Liquid Glass in dark mode.
2. More of UIKit: date and other pickers, `UISheetPresentationController`.
3. `Compression`, for Lottie, and more Core Image filters.
4. The open questions at the end of every spec.
