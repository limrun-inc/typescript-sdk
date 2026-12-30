# `lim preview`

**SwiftUI previews in your browser. No simulator needed.**

<img src="Docs/media/ios-preview.webp" width="100%" alt="Swift code on the left and the running app in a browser on the right. Each edit to the code shows up in the app, on the same screen.">

`lim preview` compiles your Swift code to WebAssembly and runs it in a web page. You can tap, scroll and type in the app. When you save a file, the change shows in two to three seconds, on the screen where you were.

Coding agents can use it too: they read the screen, tap through the app and take screenshots from the command line.

## Start

You need a Mac with Xcode, and Chrome, Edge, Brave or another Chromium browser.

```bash
npm install -g lim
cd ~/path/to/MyApp
lim preview
```

Your app opens in the browser. The first run asks before it downloads a Swift compiler (1.7 GB, 5.2 GB on disk) into `~/.lim/preview`, and then builds the preview. You need no Limrun account.

You can also name what to show: a project folder, an `.xcodeproj`, a Swift package or a single Swift file.

```bash
lim preview ~/path/to/MyApp.xcodeproj
```

Open only projects you trust, as with Xcode: the app you preview can read files that its project points to.

## What you can do

- **Edit and see.** Open screens, scroll positions and most `@State` stay after an edit. Compile errors and crashes appear over the app, with the file and line.
- **Try every look.** Switch between iPhones and iPads, portrait and landscape, light and dark, languages and your `#Preview`s, or show them side by side.
- **Point at it.** Press Inspect and click something in the app. That copies which of your views draws it, with file and line, and your agent gets the same from `lim preview inspect`.
- **Share it.** `lim preview build ~/path/to/MyApp -o dist` writes a folder that any web server can host.

## Use it with a coding agent

Agents use the preview from the command line. Tell yours to run `lim preview help` first, and then ask for what you want: *"Add a favorites button to the trip screen, and check it with lim preview."*

An agent runs commands like these, and you can too. Start the preview once with `serve`. The others find it, need no browser window, and print what is on the screen afterwards:

```bash
lim preview serve ~/path/to/MyApp &
lim preview wait-for "Trips"
lim preview tap "Add"
lim preview type "Oslo" --into "City"
lim preview screenshot screen.png
```

An agent cannot answer the question about the download. Run `lim preview setup` once before you let it work.

## When you need a real simulator

`lim preview` is for the screens you are working on. It is a new SwiftUI written for the web, so it looks close to iOS, not identical, and it does not have all of iOS. Of 51 open source apps tried without changes, [26 start](Docs/Status.md#apps-that-run). For the rest, [Limrun](https://limrun.com) runs real iOS simulators and Xcode builds in the cloud.

| You want to | Use |
| --- | --- |
| See a view change while you edit it | `lim preview` |
| Check dark mode, iPad, landscape or another language | `lim preview` |
| Tap through an app that uses SwiftUI and the [supported frameworks](Docs/Status.md) | `lim preview` |
| Use the camera, in-app purchases, or a framework the preview lacks | Limrun simulator |
| Confirm the exact look and behavior before you ship | Limrun simulator |
| Run `xcodebuild` or tests, or make a signed build | Limrun Xcode |

The [main README](../README.md#preview-or-simulator) compares them feature by feature.

From your app's folder:

```bash
lim run
```

This builds the app on a cloud Mac and opens it on a simulator that you can use in your browser. You need a Limrun account for it. The [quickstart](https://docs.limrun.com/quickstart) has the details.

## How it works

1. The normal Swift compiler builds your code for WebAssembly. In place of Apple's SwiftUI, it uses the one in this repository.
2. That SwiftUI does the layout, gestures, navigation and animation, and draws every pixel with WebGPU.
3. A small script in the page passes your taps and keys to the app.

Tests play 13 sample apps on iOS and in Chrome, and compare the pictures and animations. The runtime holds no Apple code or fonts: see the [clean-room rules](Docs/CleanRoom.md). The recordings from iOS, in `Examples` and `Devices`, show Apple's fonts and symbols. They are only there for comparison.

## Learn more

- [What works and what does not](Docs/Status.md): frameworks, limits and the apps we tried
- [Every supported view and modifier](Docs/Support.md)
- [Swift packages, files and languages](Docs/Packages.md)
- [How close each sample is to iOS](Docs/Parity.md)
- [How fast it is](Docs/Benchmarks.md), and how it was measured
- [How the code is organized](Docs/Architecture.md)

## Contribute

[CONTRIBUTING.md](CONTRIBUTING.md) shows how to run the code in this folder, and how to add a view or fix one. The project began in December 2026 and changes daily. The license is [Apache 2.0](../LICENSE).

SwiftUI, Xcode, iOS and SF Symbols are trademarks of Apple Inc. This project is not affiliated with Apple.
