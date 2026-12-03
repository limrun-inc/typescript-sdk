# @limrun/ai-sdk

[Vercel AI SDK](https://ai-sdk.dev) tools that drive one Limrun iOS simulator or Android emulator. Your code creates the device, hands the model tools bound to it, and deletes it when the run ends. The model never sees an instance ID or your API key, so it can act only on that device.

## Install

```sh
npm install @limrun/ai-sdk @limrun/api ai zod
```

Set `LIM_API_KEY` to an API key from the Limrun console (**Settings**, **API Keys**). Only your code uses it, to create and delete the device.

## Example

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

To let a model create and delete devices itself, or to drive macOS virtual machines, connect the AI SDK MCP client to the [Limrun remote MCP server](https://docs.limrun.com/agents/remote-mcp) instead.
