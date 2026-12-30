![Limrun: lim preview, CLI and SDKs](.github/cover.png)

# lim

[![lim on npm](https://img.shields.io/npm/v/lim.svg?label=lim)](https://npmjs.org/package/lim)
[![@limrun/api on npm](https://img.shields.io/npm/v/@limrun/api.svg?label=@limrun/api)](https://npmjs.org/package/@limrun/api)
[![License: Apache 2.0](https://img.shields.io/badge/license-Apache%202.0-black.svg)](LICENSE)

Build, run and test mobile and desktop apps, by hand or with a coding agent. `lim` is the command line for [Limrun](https://limrun.com), which runs simulators, emulators and build machines in the cloud:

```bash
npm install -g lim
lim run
```

This repository holds the CLI, with [`lim preview`](#lim-preview), and the SDKs.

[Quickstart](https://docs.limrun.com/quickstart) · [Docs](https://docs.limrun.com) · [Examples](examples) · [Console](https://console.limrun.com)

## `lim preview`

**SwiftUI previews in your browser. No simulator needed.** In your app's folder:

```bash
lim preview
```

Save a Swift file, and the running app changes in your browser, on the screen you were on. No simulator runs. Your SwiftUI code is compiled to WebAssembly and drawn with WebGPU.

![Asking Claude to change a SwiftUI app while the app updates in the browser beside the chat](.github/media/lim-preview.webp)

It runs on your Mac, without a Limrun account. It needs Xcode, and Chrome or another Chromium browser. The first run asks before it downloads a Swift compiler (1.7 GB, 5.2 GB on disk). The [preview guide](preview) has the details.

When a screen needs real iOS, run the same project on a Limrun simulator with the CLI.

### Preview or simulator?

|                                                      | `lim preview`                                                                 | Limrun simulator                                                             |
| ---------------------------------------------------- | ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| **Where it runs**                                    | On your Mac, in a Chromium browser                                            | In the cloud, on Apple's iOS Simulator (iOS 17, 18, 26 or 27; iPad 26 or 27) |
| **Shows an edit**                                    | In about two to three seconds, on the same screen                             | After a cloud build. Hot reload can keep the app's state                     |
| **Looks like iOS**                                   | [Close, not identical](preview/Docs/Parity.md)                                | Yes                                                                          |
| **iPhone and iPad, landscape, dark mode, languages** | Yes                                                                           | Yes                                                                          |
| **Agents can read the screen, tap and type**         | Yes                                                                           | Yes                                                                          |
| **SwiftUI**                                          | [Common views and modifiers](preview/Docs/Support.md)                         | Yes                                                                          |
| **UIKit**                                            | [Part of it](preview/Docs/Status.md)                                          | Yes                                                                          |
| **SwiftData and Core Data**                          | Yes, but saved data is gone after an edit                                     | Yes                                                                          |
| **Maps**                                             | Markers and lines on a plain grid, no streets                                 | Yes                                                                          |
| **Swift packages**                                   | [Many, but no Objective-C, macros or build plugins](preview/Docs/Packages.md) | Yes                                                                          |
| **Objective-C, React Native and Flutter**            | No                                                                            | Yes                                                                          |
| **Camera and microphone**                            | No                                                                            | Yes: your browser's camera or a video, and a sound file                      |
| **Location and test push notifications**             | No                                                                            | Yes                                                                          |
| **In-app purchases**                                 | No                                                                            | [Yes](examples/ios-iap-testing)                                              |
| **XCTest, Maestro, Appium and Detox**                | No                                                                            | Yes                                                                          |
| **Bluetooth, NFC and motion sensors**                | No                                                                            | No, use a real iPhone                                                        |

## CLI

In your project folder, `lim run` finds your iOS, Android or macOS project, builds it on a cloud machine, opens it on a cloud device and prints a link where you can watch and control it. You don't need a Mac, Xcode or the Android SDK. The first time, it opens your browser so you can sign in, and it adds the Limrun agent skills to your project.

You can also take each step yourself, and use the app by the names on its screen:

![Building an app with lim, starting a simulator and tapping through the app from the terminal](.github/media/cli.webp)

The output is from a real run, with the log and the waits shortened. The [CLI README](packages/cli) shows the same steps for Android, CI and scripts.

### With a coding agent

```bash
lim skills install
```

This teaches Claude Code, Cursor and Codex to build your app, use it and check their own work. See [Set up a coding agent](https://docs.limrun.com/agents/setup).

## SDKs

```bash
npm install @limrun/api
```

Set `LIM_API_KEY` to a key from the [console](https://console.limrun.com/api-keys), then start a simulator and use it:

```ts
import Limrun, { Ios } from '@limrun/api';

const limrun = new Limrun();
const instance = await limrun.iosInstances.create({ wait: true });

const ios = await Ios.createInstanceClient({
  apiUrl: instance.status.apiUrl!,
  token: instance.status.token!,
});
await ios.openUrl('https://example.com');
const { base64 } = await ios.screenshot();

ios.disconnect();
await limrun.iosInstances.delete(instance.metadata.id);
```

Android emulators, macOS and Windows virtual machines, Chrome browsers, and Xcode and Gradle builds work the same way. The [SDK guide](docs/sdk.md) covers each of them, and [api.md](api.md) lists the API's methods.

The package on npm also holds these guides and the main SDK pages of the docs, as they were when your version was released. Point your coding agent at them in your project's `AGENTS.md`:

```md
Before you write code with `@limrun/api`, read `node_modules/@limrun/api/docs/README.md` and the guide it lists for the task.
```

There are also SDKs for [Go](https://github.com/limrun-inc/go-sdk), [Python](https://github.com/limrun-inc/python-sdk) and [Java](https://github.com/limrun-inc/java-sdk).

### Put a live device in your product

[`@limrun/ui`](packages/ui) streams a device into a React app. People can tap and type in it:

```tsx
import { RemoteControl } from '@limrun/ui';

const { endpointWebSocketUrl, streamToken } = instance.status;

<RemoteControl url={endpointWebSocketUrl!} token={streamToken!} />;
```

The [fullstack example](examples/fullstack) has both the server and the page.

## What is in here

| Package                                             | What it does                                    |
| --------------------------------------------------- | ----------------------------------------------- |
| [`lim`](packages/cli)                               | The command line                                |
| [`preview`](preview)                                | Shows SwiftUI apps in the browser               |
| [`@limrun/api`](docs/sdk.md)                        | The TypeScript SDK                              |
| [`@limrun/ui`](packages/ui)                         | React components that stream devices            |
| [`@limrun/ai-sdk`](packages/ai-sdk)                 | Vercel AI SDK tools that let agents use devices |
| [`@limrun/detox`](packages/detox)                   | Detox on cloud simulators                       |
| [`@limrun/apple-auth`](packages/apple-auth)         | Apple sign-in, signing and App Store Connect    |
| [`@limrun/play-auth`](packages/play-auth)           | Google sign-in and Google Play publishing       |
| [`@limrun/device-install`](packages/device-install) | Installs apps on a real iPhone from the browser |
| [`@limrun/xdelta3-wasm`](packages/xdelta3-wasm)     | Makes small file patches, in WebAssembly        |

The [examples](examples) include [Appium](examples/appium-ios), [Maestro](examples/maestro-ios), [Detox](examples/detox-ios), [Playwright](examples/playwright), [hot reload](examples/ios-hot-reload), [in-app purchases](examples/ios-iap-testing) and [publishing to the stores](examples/publish-to-stores).

## Contributing

[Open an issue](https://github.com/limrun-inc/lim/issues) with a bug, a question or an idea. To change the code, start with [CONTRIBUTING.md](CONTRIBUTING.md). To report a security problem, see [SECURITY.md](SECURITY.md).

Licensed under [Apache 2.0](LICENSE). Some packages use the MIT license, as their `package.json` says.
