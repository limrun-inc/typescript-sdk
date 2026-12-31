![Limrun AI SDK](https://raw.githubusercontent.com/limrun-inc/lim/main/.github/cover-ai-sdk.png)

# @limrun/ai-sdk

[Vercel AI SDK](https://ai-sdk.dev) tools that let your agent use [Limrun](https://limrun.com) iOS simulators, Android emulators and macOS virtual machines in the cloud.

[Guide](https://docs.limrun.com/agents/ai-sdk) · [Console](https://console.limrun.com)

Pick one of two ways to use them:

- **Your code owns the device**: `iosTools(client)`, `androidTools(client)`, and `macosTools(client)` bind every tool to one device your code created. The model never sees an instance ID or your API key, so it can act only on that device. Use it for test runners and backend jobs.
- **The agent owns the devices**: `limrunTools()` lets the model create, list, drive, and delete devices across your organization. Use it for agents that decide which devices they need, such as software factories.

## Install

```sh
npm install @limrun/ai-sdk @limrun/api ai zod
```

Set `LIM_API_KEY` to an API key from the Limrun console (**Settings**, **API Keys**).

## Drive a device your code creates

```ts
import { generateText, isStepCount } from 'ai';
import Limrun, { Ios } from '@limrun/api';
import { iosTools } from '@limrun/ai-sdk';

const lim = new Limrun();
const instance = await lim.iosInstances.create({ wait: true });
const client = await Ios.createInstanceClient({
  apiUrl: instance.status.apiUrl!,
  token: instance.status.token!,
});

try {
  const { text } = await generateText({
    model: 'anthropic/claude-sonnet-5.5',
    tools: iosTools(client),
    stopWhen: isStepCount(20),
    prompt: 'Open https://limrun.com in Safari and tell me what the page heading says.',
  });
  console.log(text);
} finally {
  client.disconnect();
  await lim.iosInstances.delete(instance.metadata.id);
}
```

For Android, create the instance with `lim.androidInstances.create`, connect with `createInstanceClient` from `@limrun/api`, and pass the client to `androidTools`. For macOS, create it with `lim.macosInstances.create`, connect with `lim.macosInstances.createClient`, and pass the client to `macosTools`.

## Tools

The tool names and inputs follow the methods of the `@limrun/api` instance clients. Each factory returns a plain object, so you can pass a subset of the tools. The tools use the client you pass and do not disconnect it.

The `installApp` tools take an https URL of the app archive, or the name of an app uploaded to Limrun. A name works here only when the instance's role allows reading that app; `limrunTools` signs names with your API key instead.

| `iosTools(client)`                              | What it does                                                                                                                                                                                                                           |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `screenshot`                                    | Screenshot (sent to the model as an image) and accessibility tree.                                                                                                                                                                     |
| `performActions`                                | Runs a batch of actions in the shape of `client.performActions`: taps, element actions, typing, keys, scrolling, waits, and buttons, plus the `ax*` actions `elementAction`, `customElementAction`, `scrollPage` and `waitForElement`. |
| `openUrl`                                       | Opens a URL in Safari or a deeplink in its app.                                                                                                                                                                                        |
| `installApp`                                    | Installs an app from an https URL or an uploaded app name.                                                                                                                                                                             |
| `listApps`, `launchApp`, `terminateApp`         | Lists, launches, or stops apps by bundle ID.                                                                                                                                                                                           |
| `softReset`                                     | Resets an app's data, or reinstalls it, and relaunches it.                                                                                                                                                                             |
| `setPermission`                                 | Grants or denies a privacy permission, such as camera or photos.                                                                                                                                                                       |
| `appLogTail`                                    | Reads an app's last log lines.                                                                                                                                                                                                         |
| `deviceInfo`                                    | Reads the simulator model, screen size, and orientation.                                                                                                                                                                               |
| `discoverStoreKitConfig`, `clearStoreKitConfig` | Makes an app's in-app purchases work without a sandbox account, or undoes it.                                                                                                                                                          |
| `simctl`                                        | Runs `xcrun simctl`, for appearance, location, the status bar, and more.                                                                                                                                                               |
| `startRecording`, `stopRecording`               | Records the screen and saves the video to Limrun.                                                                                                                                                                                      |

| `androidTools(client)`                  | What it does                                                       |
| --------------------------------------- | ------------------------------------------------------------------ |
| `screenshot`                            | Screenshot (sent to the model as an image) and UIAutomator XML.    |
| `tap`, `setText`, `pressKey`            | Taps or types at an element selector or a point, or presses a key. |
| `scrollScreen`, `scrollElement`         | Scrolls the screen or a container.                                 |
| `findElement`                           | Finds the elements that match a selector.                          |
| `openUrl`                               | Opens a URL or deeplink.                                           |
| `installApp`                            | Installs an APK from an https URL or an uploaded app name.         |
| `listApps`, `launchApp`, `terminateApp` | Lists, launches, or stops apps by package name.                    |
| `logcat`                                | Reads the last device log lines, for every app or a running one.   |
| `adbShell`                              | Runs an `adb shell` command line.                                  |
| `startRecording`, `stopRecording`       | Records the screen and saves the video to Limrun.                  |

| `macosTools(client)`                    | What it does                                                                               |
| --------------------------------------- | ------------------------------------------------------------------------------------------ |
| `screenshot`                            | Screenshot (sent to the model as an image) and accessibility tree.                         |
| `performActions`                        | Runs a batch of clicks, element and menu actions, typing, keys, scrolls, drags, and waits. |
| `openUrl`                               | Opens a URL in the default browser, or a deeplink in its app.                              |
| `run`                                   | Runs a shell command line as the guest's user.                                             |
| `installApp`                            | Installs an app from an https URL or an uploaded app name.                                 |
| `listApps`, `launchApp`, `terminateApp` | Lists, launches, or stops apps.                                                            |
| `appLogTail`                            | Reads an app's last log lines.                                                             |
| `startRecording`, `stopRecording`       | Records the screen and saves the video to Limrun.                                          |

Recordings are listed by `lim.iosInstances.listRecordings(instanceId)`, and its Android and macOS equivalents, with download URLs.

## Let the agent manage devices

```ts
import { generateText, isStepCount } from 'ai';
import { limrunTools } from '@limrun/ai-sdk';

const limrun = limrunTools();
try {
  const { text } = await generateText({
    model: 'anthropic/claude-sonnet-5.5',
    tools: limrun.tools,
    stopWhen: isStepCount(40),
    prompt:
      'Install my-app.tar.gz on an iOS simulator and my-app.apk on an Android emulator, sign up on each, and tell me where they differ.',
  });
  console.log(text);
} finally {
  await limrun.close();
}
```

`limrunTools()` reads `LIM_API_KEY`, or takes a `Limrun` client. The model acts with that key on every instance it can reach.

Call `close()` in a `finally` block. The model can delete devices itself, but a run can end first: the step limit is reached, a call fails, the run is cancelled, or the model forgets. `close()` deletes the devices this `limrunTools()` created that are still running, leaves other devices alone, and closes the connections so your process can exit. Without it, leftover devices keep billing until their inactivity timeout.

| `limrunTools().tools`                                                | What it does                                                                                                                                        |
| -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `createIosSimulator`, `createAndroidEmulator`, `createMacosInstance` | Creates a device, installs any apps given, waits until it is ready, and returns its ID. Also takes an inactivity timeout and a private tunnel name. |
| `getInstance`                                                        | Reads a device's state, and why it failed if it did.                                                                                                |
| `listInstances`                                                      | Lists the devices that are starting or ready, up to 50 per platform.                                                                                |
| `deleteInstance`                                                     | Deletes a device.                                                                                                                                   |
| `listUploadedApps`                                                   | Lists the apps uploaded to Limrun that can be installed by name.                                                                                    |
| `ios*`, `android*`, `macos*`                                         | The tools above with an `instanceId` input, such as `iosScreenshot`.                                                                                |

macOS is enabled per organization; elsewhere `createMacosInstance` fails with a message.

### Choose the platforms

The model reads every tool's schema on each step, about 10k tokens for all three platforms. If the agent drives only some platforms, name them:

```ts
import Limrun from '@limrun/api';
import { limrunTools } from '@limrun/ai-sdk';

const limrun = limrunTools(new Limrun(), { platforms: ['ios'] });
```

The model then gets the create and device tools of those platforms, and `getInstance`, `listInstances`, `deleteInstance` and `listUploadedApps`. `listInstances` lists only their devices, and the tools refuse an instance ID of another platform. The type of `limrun.tools` leaves out the other platforms' tools too.

Agents that already use MCP tools can connect to the [Limrun remote MCP server](https://docs.limrun.com/agents/remote-mcp) instead.
