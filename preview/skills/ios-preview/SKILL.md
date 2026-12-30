---
name: ios-preview
description: Shows a SwiftUI app in the browser without a simulator, and uses it from the command line. Use when you build or change SwiftUI views on a Mac and want to see them, tap through them or take a screenshot, or when someone asks to set up iOS Preview. Also says when to move to a real simulator or Xcode build on Limrun.
---

# iOS Preview

Edit SwiftUI, look at the result, and use the app like a person would. The command is `swiftui-web`.

**Pick the right tool first.** iOS Preview shows SwiftUI screens and most of their behavior, on a Mac. Read [references/real-simulator.md](references/real-simulator.md) and use Limrun instead when:

- this machine is not a Mac,
- the task needs something the preview lacks: the camera, streets on a map, the location, notifications, in-app purchases, widgets or SceneKit,
- the task is an Xcode build, a test run or a signed build,
- you need to confirm the exact look or behavior on iOS before you call the work done.

## Set up once

1. Look for `swiftui-web` on the `PATH`, and for a checkout at `~/.lim-preview`. If you find one, go to the next section.
2. Tell the user that the setup downloads 1.7 GB and takes 5.2 GB on disk, and wait for their yes. It needs a Mac with Xcode, and Chrome, Edge, Brave or Chromium.
3. Set it up outside their project:

   ```bash
   git clone --depth 1 https://github.com/limrun-inc/lim.git ~/.lim-preview
   ~/.lim-preview/preview/Scripts/setup.sh
   ~/.lim-preview/preview/Scripts/build.sh
   ```

Setup is done when `~/.lim-preview/preview/.build/bin/swiftui-web --help` prints the commands. Below, `swiftui-web` stands for that path.

## The loop

1. Serve the app in the background. The path is a project folder, an `.xcodeproj`, a Swift package or one Swift file.

   ```bash
   swiftui-web serve path/to/App
   ```

   The commands below need no browser window. When the user wants to watch, add `--open`, or give them the address that `serve` prints. Run the commands in the app's folder, or where you ran `serve`: that is how they find its preview when several run.

2. Read the screen, then use it. Every command prints what is on the screen afterwards.

   ```bash
   swiftui-web describe
   swiftui-web tap "Add"
   swiftui-web type "Oslo" --into "City" --replace --enter
   swiftui-web wait-for "Saved"
   ```

3. Edit the Swift files and run the next command at once. It waits for the new build. If the build fails, it prints the compiler's errors.

   The app stays on its screen and keeps most of its state. Run `restart` to see a changed starting value.

4. Look at a picture before you report. `describe` says what is there, not how it looks.

   ```bash
   swiftui-web screenshot screen.png
   ```

The change is checked when you have used it in the running app, seen it in light and dark (`show dark`), and read `info` for what the preview ignores. Tell the user that you checked it in iOS Preview, not on iOS.

When you are done and nobody is watching, run `swiftui-web stop` there. It stops that preview only: other people and agents on this Mac may have their own.

## Commands

| Command | What it does |
| --- | --- |
| `describe` | Prints the screen |
| `tap "Add"` | Taps. `tap 100 200` taps a place. `--hold 1` presses for a second, as for a context menu |
| `swipe "Kyoto" left` | Drags from an element `left`, `right`, `up` or `down`, or to another name or place. `--duration 800` drags slowly |
| `pinch "Map" 2` | Moves two fingers twice as far apart, or together below 1. `--turn 45` also turns them |
| `type "Oslo"` | Types into the active field, or the one after `--into`. `--replace` clears it first, `--enter` submits |
| `set "Volume" 0.6` | Moves a slider, from 0 to 1 |
| `scroll down` | Scrolls the middle of the screen, or at `--coordinate 200,600`, by `--amount` points |
| `wait-for "Saved"` | Waits up to 10 seconds, or `--timeout`. With `--gone`, until it is no longer there |
| `open-url "trips://kyoto"` | Opens a link in the app, through `onOpenURL` |
| `show dark` | Also `light`, `portrait`, `landscape`, or the name of a `#Preview` or device. `info` lists them |
| `restart` | Starts the app from the beginning |
| `info` | The device, what `show` takes, and what the preview does differently from iOS |
| `inspect "Oslo"` | Which of the app's views draws it, with file and line. Without a name, what a person clicked with Inspect in the page: run it when they say "this" |
| `app-log` | What the app printed since it started. `-n 20` for the last lines, `-f` to go on |
| `defaults read` | What the app keeps in `UserDefaults`. Also `defaults write KEY VALUE` and `defaults delete KEY`, which count after a `restart` |
| `record start` | Films the screen until `record stop -o film.mp4` |
| `screenshot screen.png` | Saves the app's screen without the phone |

- Elements go by their name, a part of it that only one has, their `#accessibilityIdentifier`, or a place such as `200,340`. Prefer names: places change.
- `--json` prints role, name, value, state and frame of every element.
- A command exits with 1 and says why if it could not do its work, and with 2 if it was written wrongly.

Commands and options that also exist in `lim ios` have the same names there. Where it works with element trees, use names here: `ax tree` is `describe`, `ax tap --ax-label "Add"` is `tap "Add"`, `ax tap --ax-unique-id add` is `tap "#add"`, `ax wait-for` is `wait-for`, and `set-orientation landscape-left` is `show landscape`.

## When something is off

- **A view looks wrong.** Check `info`. If the preview ignores that modifier, the app's code is fine: leave it, and check on a real simulator.
- **A module or type is missing.** Write the code for iOS, without `#if` for the preview: it ships to real phones. `--stand-ins FOLDER` names a Swift package whose targets take its place. If the feature itself is what you are working on, use a real simulator.
- **A server does not answer.** Browsers block servers that do not allow cross-origin calls. Use sample data, or a real simulator.
- **The app stops.** The message names the lines of the app that led there. Fix and save, or run `restart`. `Int` has 32 bits here and 64 on iOS, so a number over two billion stops the app: use `Int64` or `Double`.
- **Saved data is gone.** SwiftData and Core Data start empty after a `restart` or a reload. `UserDefaults` stays.
- **Text has other shapes.** Fonts match iOS on a Mac only.
