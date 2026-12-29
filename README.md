![Limrun: iOS Preview, CLI and SDKs](.github/cover.png)

# lim

[![lim on npm](https://img.shields.io/npm/v/lim.svg?label=lim)](https://npmjs.org/package/lim)
[![@limrun/api on npm](https://img.shields.io/npm/v/@limrun/api.svg?label=@limrun/api)](https://npmjs.org/package/@limrun/api)
[![License: Apache 2.0](https://img.shields.io/badge/license-Apache%202.0-black.svg)](LICENSE)

Build, run and test mobile and desktop apps from any computer, by hand or with a coding agent. This repository holds the open source tools for it:

- **[iOS Preview](#ios-preview)** runs a SwiftUI app in your browser and updates it when you save. It is coming to this repository next.
- **[CLI](#cli)** builds your app and runs it on a cloud simulator, emulator or virtual machine, from the terminal.
- **[SDKs](#sdks)** do the same from your code, and put a live device in your own product.

[Quickstart](https://docs.limrun.com/quickstart) · [Docs](https://docs.limrun.com) · [Examples](examples) · [Console](https://console.limrun.com)

## iOS Preview

Save a Swift file, and the running app changes in your browser, on the screen you were on. No simulator runs. Your SwiftUI code is compiled to WebAssembly and drawn with WebGPU.

![Editing a SwiftUI row while the app updates in the browser](.github/media/ios-preview.webp)

It is early. It needs a Mac with Xcode, and it runs part of SwiftUI and UIKit. The code is moving into this repository, so watch it to hear when it lands. When a screen needs real iOS, run the same project on a simulator with the CLI.

## CLI

```bash
npm install -g lim
lim run
```

`lim run` finds your iOS, Android or macOS project, builds it on a cloud machine, opens it on a cloud device and prints a link where you can watch and control it. You don't need a Mac, Xcode or the Android SDK.

You can also take each step yourself, and use the app by the names on its screen:

![Building an app with lim, starting a simulator and booking a trip in it from the terminal](.github/media/cli.webp)

The output and its speed are real, with the build log shortened. The [CLI README](packages/cli) shows the same steps for Android, CI and scripts.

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

Android emulators, macOS and Windows virtual machines, Chrome browsers, and Xcode and Gradle builds work the same way. The [SDK guide](docs/sdk.md) covers each of them, and [api.md](api.md) lists every method.

There are also SDKs for [Go](https://github.com/limrun-inc/go-sdk), [Python](https://github.com/limrun-inc/python-sdk) and [Java](https://github.com/limrun-inc/java-sdk).

### Put a live device in your product

[`@limrun/ui`](packages/ui) streams a device into a React app. People can tap and type in it:

```tsx
import { RemoteControl } from '@limrun/ui';

<RemoteControl url={instance.status.endpointWebSocketUrl!} token={instance.status.streamToken!} />;
```

The [fullstack example](examples/fullstack) has both the server and the page.

## What is in here

| Package                                             | What it does                                             |
| --------------------------------------------------- | -------------------------------------------------------- |
| [`lim`](packages/cli)                               | The command line                                         |
| [`@limrun/api`](docs/sdk.md)                        | The TypeScript SDK                                       |
| [`@limrun/ui`](packages/ui)                         | React components that stream devices                     |
| [`@limrun/ai-sdk`](packages/ai-sdk)                 | Vercel AI SDK tools that let agents use devices          |
| [`@limrun/detox`](packages/detox)                   | Detox on cloud simulators                                |
| [`@limrun/apple-auth`](packages/apple-auth)         | Apple sign-in, signing and App Store Connect             |
| [`@limrun/play-auth`](packages/play-auth)           | Google sign-in and Google Play publishing                |
| [`@limrun/device-install`](packages/device-install) | Installs apps on a USB-connected iPhone from the browser |
| [`@limrun/xdelta3-wasm`](packages/xdelta3-wasm)     | Makes small file patches, in WebAssembly                 |

The [examples](examples) include [Appium](examples/appium-ios), [Maestro](examples/maestro-ios), [Detox](examples/detox-ios), [Playwright](examples/playwright), [hot reload](examples/ios-hot-reload), [in-app purchases](examples/ios-iap-testing) and [publishing to the stores](examples/publish-to-stores).

## Contributing

[Open an issue](https://github.com/limrun-inc/lim/issues) with a bug, a question or an idea. To change the code, start with [CONTRIBUTING.md](CONTRIBUTING.md). To report a security problem, see [SECURITY.md](SECURITY.md).

Licensed under [Apache 2.0](LICENSE). Some packages use the MIT license, as their `package.json` says.
