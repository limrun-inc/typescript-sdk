# How fast it is

Measured on 30 December 2026 on a Mac with an M5 Pro, macOS 27.2 and Xcode 27.3, while other work ran (load 8 to 10). The app is [strength-training](https://github.com/danielkuhlwein/strength-training), an open source app of 11,700 lines, unchanged. Your numbers will differ.

## From an edit to the screen

The edit changes one text in `TodayView.swift`. Each was made five times; the table has the middle one and the range.

| | iOS Preview | Xcode and a simulator |
| --- | --- | --- |
| First build, nothing cached | 7.3 s | 11.9 s |
| After an edit | 2.9 s (2.9 to 3.0) | 3.9 s (3.9 to 4.5) |
| After an edit to a small app, 158 lines | 1.9 s (1.9 to 2.0) | not measured |

- iOS Preview: from saving the file until `swiftui-web wait-for` finds the new text on the screen.
- Xcode: `xcodebuild` for a simulator that is already running, then `simctl install` and `simctl launch`. It ends when `launch` returns, which is before the app shows. Starting the simulator is not counted, and neither are Xcode's own previews.
- The first builds were made once each.

## In the browser

A release build (`swiftui-web build`), read from a server on the same Mac, in Aside (Chromium) at 120 frames per second:

| | |
| --- | --- |
| The app of 11,700 lines, from opening the page to its first screen | 0.25 s (first time 0.30 s) |
| A list of 100 or 1,000 rows with switches, while scrolling | under 1 ms of work for most frames, at most 2 of 120 late |
| When the large title folds away, once | 15 ms with 100 rows, 90 to 103 ms with 1,000 |
| A list of 1,000 rows, after a change | 65 ms (62 to 72) |

Every change builds the whole view tree again, so long lists take longer: about 0.07 ms for each row. Scrolling only moves what is there.

## Size

| | Plain | gzip | brotli |
| --- | --- | --- | --- |
| App with one list | 33.1 MB | 9.8 MB | 6.6 MB |
| The app of 11,700 lines | 34.1 MB | 10.1 MB | 6.9 MB |

Most of it is Foundation and the runtime, so a larger app adds little. Pictures and fonts of the app come on top.
