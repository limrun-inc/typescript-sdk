# @limrun/ai-sdk

[Vercel AI SDK](https://ai-sdk.dev) tools that drive Limrun iOS simulators and Android emulators. Pick one of two ways to use them:

- **Your code owns the device**: `iosTools(client)` and `androidTools(client)` bind every tool to one device your code created. The model never sees an instance ID or your API key, so it can act only on that device. Use it for test runners and backend jobs.
- **The agent owns the devices**: `limrunTools()` lets the model create, list, drive and delete devices across your organization. Use it for agents that decide which devices they need, such as software factories.

## Install

```sh
npm install @limrun/ai-sdk @limrun/api ai zod
```

Set `LIM_API_KEY` to an API key from the Limrun console (**Settings**, **API Keys**).

## Drive a device your code creates

```ts
import { generateText, stepCountIs } from 'ai';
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
    stopWhen: stepCountIs(20),
    prompt: 'Open https://lim.run in Safari and tell me what the page heading says.',
  });
  console.log(text);
} finally {
  client.disconnect();
  await lim.iosInstances.delete(instance.metadata.id);
}
```

For Android, create the instance with `lim.androidInstances.create`, connect with `createInstanceClient` from `@limrun/api`, and pass the client to `androidTools`.

## Tools

The tool names and inputs follow the methods of the `@limrun/api` instance clients.

| `iosTools(client)`                      | What it does                                                                                                                                                |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `screenshot`                            | Screenshot (sent to the model as an image) and accessibility tree.                                                                                          |
| `performActions`                        | Runs a batch of actions in order, in the shape of `client.performActions`: taps, element actions, typing, keys, scrolling, waits, buttons, and raw touches. |
| `openUrl`                               | Opens a URL in Safari or a deeplink in its app.                                                                                                             |
| `listApps`, `launchApp`, `terminateApp` | Lists, launches, or stops apps by bundle ID.                                                                                                                |
| `appLogTail`                            | Reads an app's last log lines.                                                                                                                              |

| `androidTools(client)`                  | What it does                                                       |
| --------------------------------------- | ------------------------------------------------------------------ |
| `screenshot`                            | Screenshot (sent to the model as an image) and UIAutomator XML.    |
| `tap`, `setText`, `pressKey`            | Taps or types at an element selector or a point, or presses a key. |
| `scrollScreen`, `scrollElement`         | Scrolls the screen or a container.                                 |
| `findElement`                           | Finds the elements that match a selector.                          |
| `openUrl`                               | Opens a URL or deeplink.                                           |
| `listApps`, `launchApp`, `terminateApp` | Lists, launches, or stops apps by package name.                    |

Each factory returns a plain object, so you can pass a subset of the tools. The tools use the client you pass and do not disconnect it.

## Let the agent manage devices

```ts
import { generateText, stepCountIs } from 'ai';
import { limrunTools } from '@limrun/ai-sdk';

const limrun = limrunTools();
try {
  const { text } = await generateText({
    model: 'anthropic/claude-sonnet-5.5',
    tools: limrun.tools,
    stopWhen: stepCountIs(40),
    prompt:
      'Open https://lim.run on an iOS simulator and an Android emulator, compare the headings, then delete both.',
  });
  console.log(text);
} finally {
  limrun.close();
}
```

`limrunTools()` reads `LIM_API_KEY`, or takes a `Limrun` client. The model acts with that key on every instance it can reach. `close()` disconnects the device clients; it does not delete instances. A device the model does not delete stops after its inactivity timeout.

| `limrunTools().tools`                         | What it does                                                         |
| --------------------------------------------- | -------------------------------------------------------------------- |
| `createIosSimulator`, `createAndroidEmulator` | Creates a device, waits until it is ready, and returns its ID.       |
| `listInstances`                               | Lists the simulators and emulators that are starting or ready.       |
| `deleteInstance`                              | Deletes a simulator or emulator.                                     |
| `ios*`, `android*`                            | The tools above with an `instanceId` input, such as `iosScreenshot`. |

To drive macOS virtual machines, or to use Limrun from an agent that already speaks MCP, connect the AI SDK MCP client to the [Limrun remote MCP server](https://docs.limrun.com/agents/remote-mcp).
