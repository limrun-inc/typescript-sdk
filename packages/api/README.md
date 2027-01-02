![Limrun TypeScript SDK](https://raw.githubusercontent.com/limrun-inc/lim/main/.github/cover-api.png)

# @limrun/api

`@limrun/api` is the TypeScript SDK for [Limrun](https://limrun.com). It starts iOS simulators, Android emulators, macOS and Windows virtual machines, Chrome browsers, and Xcode and Gradle builds in the cloud, and controls them from your code.

[Quickstart](https://docs.limrun.com/quickstart) · [SDK docs](https://docs.limrun.com/reference/sdk) · [API methods](api.md) · [Examples](https://github.com/limrun-inc/lim/tree/main/examples) · [Console](https://console.limrun.com)

## Install

```sh
npm install @limrun/api
```

Set `LIM_API_KEY` to a key from the [console](https://console.limrun.com/api-keys).

The package also holds the main SDK pages of the docs, as they were when your version was released. Point your coding agent at them in your project's `AGENTS.md`:

```md
Before you write code with `@limrun/api`, read `node_modules/@limrun/api/docs/README.md` and the guide it lists for the task.
```

## Usage

Start an iOS simulator, open a page and take a screenshot:

```ts
import Limrun, { Ios } from '@limrun/api';

const limrun = new Limrun();
const instance = await limrun.iosInstances.create({ wait: true });

try {
  const ios = await Ios.createInstanceClient({
    apiUrl: instance.status.apiUrl!,
    token: instance.status.token!,
  });
  await ios.openUrl('https://example.com');
  const { base64 } = await ios.screenshot();
  ios.disconnect();
} finally {
  await limrun.iosInstances.delete(instance.metadata.id);
}
```

### Request & Response types

This library includes TypeScript definitions for all request params and response fields. You may import and use them like so:

<!-- prettier-ignore -->
```ts
import Limrun from '@limrun/api';

const limrun = new Limrun();
const androidInstance: Limrun.AndroidInstance = await limrun.androidInstances.create({ wait: true });
```

Documentation for each method, request param, and response field are available in docstrings and will appear on hover in most modern editors.

## Workload identity federation

Authenticate with a JWT from your identity provider after an organization admin
creates a [federation binding](https://docs.limrun.com/access/workload-identity-federation).
Point the client at a file your runtime keeps current, such as a Kubernetes projected token:

```ts
const client = new Limrun({
  workloadTokenFile: '/var/run/identity/token',
  bindingId: 'binding_REPLACE_WITH_BINDING_ID',
});
```

Or pass the JWT itself. A string is exchanged as is on every renewal, so it stops working once
that JWT expires. Pass a function instead when the client outlives the JWT; the SDK calls it
for every exchange:

```ts
const client = new Limrun({
  workloadToken: async () => getIdTokenFromYourProvider(),
  bindingId: 'binding_REPLACE_WITH_BINDING_ID',
});
```

In [GitHub Actions](https://docs.limrun.com/access/workload-identity-federation/github-actions),
the Limrun CLI requests the job's OIDC token automatically when the job has
`id-token: write` and you set `LIMRUN_WORKLOAD_IDENTITY_BINDING_ID` without other
credentials. If you use the SDK directly, pass a `workloadToken` callback that
requests a fresh token for your provider's audience. The SDK calls it again
when the Limrun access token needs renewal.

Some platforms never show the JWT to the workload. Their egress proxy adds it to outbound
requests instead. Configure the proxy to send the JWT to `sts.limrun.com` in the
`X-Limrun-Subject-Token` header, and tell the client not to send one:

```ts
const client = new Limrun({
  workloadTokenInjected: true,
  bindingId: 'binding_REPLACE_WITH_BINDING_ID',
});
```

If the proxy terminates TLS with its own certificate authority, Node needs it too, for example
through `NODE_EXTRA_CA_CERTS`.

Alternatively, set `LIMRUN_WORKLOAD_IDENTITY_BINDING_ID` and one of
`LIMRUN_WORKLOAD_IDENTITY_TOKEN` (the JWT), `LIMRUN_WORKLOAD_IDENTITY_TOKEN_FILE`, or
`LIMRUN_WORKLOAD_IDENTITY_TOKEN_INJECTED=true`, and use
the default client constructor. Explicit options take precedence over environment variables,
and a token over a file. An API key takes precedence over workload identity when configured.
The SDK caches a short-lived Limrun access token and reads the identity again on renewal.
The access token never outlives the JWT it was exchanged for. `LIMRUN_STS_BASE_URL` overrides
the default token service at `https://sts.limrun.com`.

The instance's `status.token` grants `control` on that instance. It permits runtime
operations and reading the instance record, but cannot create, update, or delete
instance records. Use your configured API key or federated client for those calls,
with the corresponding `create`, `update`, or `delete` permission. Existing `all`
grants include both runtime control and lifecycle management. See the
[permissions reference](https://docs.limrun.com/access/permissions).

An instance token expires after some hours. An open connection outlives it, but a reconnect or a new
request needs a valid one. When a client or tunnel runs longer than that, pass a function as `token`.
It runs for every connection and request, so keep a token while it is valid:

```ts
import { createInstanceClient } from '@limrun/api';
import { instanceToken } from '@limrun/api/instance-token';

let token = instanceToken(instance);
let renewAt = Date.now() + 60 * 60 * 1000;

const android = await createInstanceClient({
  apiUrl: instance.status.apiUrl!,
  adbUrl: instance.status.adbWebSocketUrl,
  token: async () => {
    if (Date.now() >= renewAt) {
      token = instanceToken(await client.androidInstances.get(instance.metadata.id));
      renewAt = Date.now() + 60 * 60 * 1000;
    }
    return token;
  },
});
```

## Workload permissions

An instance's role controls which resources its workload can access. Set
`spec.role.permissions` when creating an Xcode, Gradle, iOS, Android, or macOS instance:

```ts
spec: {
  role: {
    permissions: ['asset:name/releases/app.apk:upload'],
  },
}
```

Permission strings follow `resource:target:verb`. Assets are the first supported
resource type. The role is a general workload authorization policy; it is separate
from build settings and upload destinations.

The creator must have authority to delegate every permission in the list.
Permissions can be updated explicitly on a live instance. A build request itself
does not change its role.
Use `role: { permissions: [] }` when a workload needs no resource access. Omitting
`role` retains the organization's compatibility default. The SDK sends the
permission list as supplied and does not infer grants from later operations.

### Asset upload example

Grant access at creation, then pass a concrete `upload.target` when building:

```ts
const instance = await client.gradleInstances.create({
  wait: true,
  spec: {
    role: {
      permissions: [
        'asset:name/releases/app.apk:create',
        'asset:name/releases/app.apk:upload',
        'asset:name/releases/app.apk:update',
      ],
    },
  },
});
const gradle = await client.gradleInstances.createClient({ instance });
await gradle.sync('./android-app', { watch: false });
await gradle.gradlebuild({ upload: { target: 'name/releases/app.apk' } });
```

Xcode uses the same upload options:
`xcode.xcodebuild(undefined, { upload: { target: 'name/releases/app.ipa' } })`.
Grant the corresponding `.ipa` permissions when creating that Xcode instance.
`create` permits creating a missing named asset, `upload` permits writing its
contents, and `update` permits applying metadata and the default expiry.
An existing asset ID can replace `name/...` in both the permissions and target.

Permissions may use `*` and `?` in name patterns, such as
`asset:name/releases/app-*.apk:upload`. Assigning any pattern requires the caller
to have `asset:*:<verb>` or broader authority for that verb. Upload targets are
always concrete names or IDs. Names are literal, including slashes and colons;
do not percent-encode them.

An existing signed URL still works with
`upload: { signedUploadUrl: 'https://storage.example/upload' }` and needs no asset
grants on the workload. Fetch download URLs through `client.assets` with the
caller's read permission after the upload completes. See the
[Xcode example](https://github.com/limrun-inc/lim/tree/main/examples/xcode-sandbox) for a complete build and download flow.

## Disk snapshots

Pass `spec.snapshot` when creating an Xcode instance to restore a saved workspace
and publish the next successful build when the instance terminates:

```ts
const instance = await client.xcodeInstances.create({
  wait: true,
  spec: { snapshot: { key: 'myapp-main' } },
});
const { snapshot } = await client.xcodeInstances.followSnapshot(instance.metadata.id);
```

Check `snapshot.restore.phase` before syncing and building. Use `getSnapshot` to
read the current state and `bindSnapshotKey` to set a publication key once on an
instance already prepared for snapshots. A save watcher uses `followSnapshot`
with `side: 'save'`; subscribe before deleting the instance. See the
[disk snapshot guide](https://docs.limrun.com/ios/snapshots) for the full lifecycle.

Existing `spec.cache`, `getCache`, `bindCacheKey`, `followCache`, and cache-named
types remain supported. Snapshot methods expose the saved key as
`save.snapshotKey`; legacy methods keep `save.cacheKey`.

iOS, macOS, Windows and Chrome instances save under the key they were created with when they
terminate. Open the stream first and delete once it is open, to see every step of the save:

```ts
const { snapshot, gone } = await client.chromeInstances.followSnapshot(id, {
  onOpen: () => client.chromeInstances.delete(id).catch(console.error),
});
// snapshot.save.phase is 'published' when the profile was saved. With gone set, the outcome is unknown.
```

An iOS save ends as `saved` instead of `published`. A deleted instance is `terminating` while it
shuts down, which includes the save, and `get` returns the outcome once it is `terminated`. Wait for
`terminated` or for `followSnapshot` before you create an instance from the same key.

A Gradle snapshot can be encrypted with a key you hold. Limrun stores no copy of
it, so losing the key loses the snapshot. Instead of `spec.snapshot`, give the
instance's role the snapshot's asset names (key `k` is the asset `shared/k`) and
send the names and the key to the running instance:

```ts
const key = 'myapp-main';
const instance = await client.gradleInstances.create({
  wait: true,
  spec: {
    role: {
      permissions: [
        `asset:name/shared/${key}:read`,
        `asset:name/shared/${key}:create`,
        `asset:name/shared/${key}:upload`,
        `asset:name/shared/${key}:update`,
      ],
    },
  },
});
const gradle = await client.gradleInstances.createClient({ instance });
// SNAPSHOT_KEY holds 32 random bytes in base64, such as from: openssl rand -base64 32
const { restore } = await gradle.restoreSnapshot({ key, encryptionKey: process.env.SNAPSHOT_KEY });
```

`restoreSnapshot` resolves when the restore ends; check `restore.phase` before
syncing. The instance encrypts its save at termination with the same key. A
restore with another key fails with `key_mismatch` and the stored snapshot is kept.

An iOS simulator snapshot is encrypted the same way. Create the instance without
`spec.snapshot`, with the same four permissions on its role, then ask the
simulator to restore:

```ts
const ios = await Ios.createInstanceClient({ apiUrl: instance.status.apiUrl, token: instance.status.token });
const { restore } = await ios.restoreSnapshot({ key, encryptionKey: process.env.SNAPSHOT_KEY });
```

Call it before changing anything on the simulator. A restore that fails with
`key_mismatch` or `key_missing` may be retried with another key; until one opens
the snapshot, the instance does not save.

## macOS instances

A macOS instance is a full macOS virtual machine. Create one and wait until it is ready:

```ts
const mac = await client.macosInstances.create({
  wait: true,
  spec: { inactivityTimeout: '10m' },
});
```

To show and control its desktop in a React app, pass the instance's stream URL and
token to `RemoteControl` from [`@limrun/ui`](https://github.com/limrun-inc/lim/tree/main/packages/ui):

```tsx
import { RemoteControl } from '@limrun/ui';

<RemoteControl url={mac.status.endpointWebSocketUrl!} token={mac.status.token!} />;
```

`status.token` controls the whole instance, so keep it on your backend and give a browser
`status.streamToken` instead. It opens the stream, including keyboard and mouse input, but
not the instance's API.

To work inside the guest, create a client for the instance. It runs shell commands as the guest's
user, turns on SSH for a public key and forwards local ports into the guest, and drives the screen:

```ts
const guest = await client.macosInstances.createClient({ instance: mac });
const result = await guest.run('sw_vers -productVersion');
await guest.enableSsh(publicKey);
const tunnel = await guest.startPortForward(2222, 22); // then: ssh -p 2222 limrun@localhost
await guest.tap({ x: 640, y: 360 });
await guest.typeText('hello');
```

A macOS instance can add headers to its own requests to the domains you name, next to
`Limrun-Instance-Id`, with no tunnel. Give them in `spec.egress.headers`: the API takes no such field, so the
SDK leaves it out of the create request, waits for the instance to be ready even with `wait: false`, sends
the set to the instance, and resolves only once it is applied. Header values stay in the instance's memory;
a secret is read with the instance's role:

```ts
const mac = await client.macosInstances.create({
  spec: {
    role: { permissions: ['secret:name/api-key:read'] },
    egress: {
      headers: {
        domains: ['api.example.com', '*.example.net'],
        values: { 'X-Run-Id': 'run-4812' },
        fromSecret: { Authorization: 'name/api-key' },
      },
    },
  },
});
```

A 502, another 5xx or a network error is retried. If the instance refuses the set, cannot read a secret, or
the retries run out, the SDK deletes the instance, unless `reuseIfExists` was set, and `create` rejects with
a `MacosEgressHeadersError`. The instance is labeled `egress-headers=<digest>` of the domains, header names
and secrets, so `reuseIfExists` returns only an instance with the same egress settings.

To change the set on a running instance, send the whole set again. Each call replaces it:

```ts
const guest = await client.macosInstances.createClient({ instance: mac });
await guest.setEgressHeaders({
  domains: ['api.example.com'],
  values: { 'X-Run-Id': 'run-4813' },
  fromSecret: { Authorization: 'name/api-key' },
});
```

A disk snapshot keeps the guest's changes between instances. It is an asset of kind
`MacOSSnapshot`, so the instance's role grants it like any asset: read on the names it restores
from, and create, upload and update on the name it saves under. Restore once the instance is ready;
the instance saves under `key` when it terminates:

```ts
const mac = await client.macosInstances.create({
  wait: true,
  spec: {
    role: {
      permissions: [
        'asset:name/my-mac*:read',
        'asset:name/my-mac:create',
        'asset:name/my-mac:upload',
        'asset:name/my-mac:update',
      ],
    },
  },
});
const guest = await client.macosInstances.createClient({ instance: mac });
await guest.restoreSnapshot({ key: 'my-mac', onProgress: (p) => console.log(p.phase, p.doneBytes) });
```

Delete the instance when you are done with `client.macosInstances.delete(mac.metadata.id)`.

## Windows instances

A Windows instance is a full Windows virtual machine. Create one and wait until it is ready:

```ts
const win = await client.windowsInstances.create({
  wait: true,
  spec: { inactivityTimeout: '10m' },
});
```

Its stream works with `RemoteControl` from [`@limrun/ui`](https://github.com/limrun-inc/lim/tree/main/packages/ui) as a macOS instance's does.
To work inside the guest, create a client for the instance. It runs PowerShell as the logged-on user,
moves files and folders in and out, turns on SSH for a public key and forwards local ports into the
guest, and drives the screen:

```ts
const guest = await client.windowsInstances.createClient({ instance: win });
const result = await guest.run('Get-ComputerInfo -Property OsName', { cwd: 'C:\\work' });
await guest.sync('./my-app', { destination: '~\\my-app' });
await guest.pushFile('./config.json', 'my-app\\config.json');
await guest.pull('C:\\work\\logs', './logs');
const access = await guest.enableSsh(publicKey);
const tunnel = await guest.startPortForward(2222, access.port); // then: ssh -p 2222 <access.user>@localhost
await guest.tap({ x: 640, y: 360 });
await guest.typeText('hello');
```

Guest paths are absolute, such as `C:\work\app`, or relative to the logged-on user's profile
folder, such as `~\app` or `app`. `run` streams its output as it comes; `exec` waits for the
command to end and answers its whole output, and can run it in `cmd` instead of PowerShell.

The client also reads and acts on the guest's UI Automation tree with the element methods of the
macOS client. Elements and selectors use UI Automation's own property names, as Inspect.exe shows
them, such as `AutomationId`, `Name`, `ControlType` and `ClassName`:

```ts
const tree = await guest.elementTree(undefined, { visibleOnly: true });
await guest.tapElement({ AutomationId: 'num1Button' });
await guest.setElementValue('hello', { ControlType: 'Document', Name: 'Text Editor' });
await guest.axSelectMenuItem(['Format', 'Word Wrap']);
await guest.axWaitForElement({ ControlType: 'Window', Name: 'Font' });
```

Delete the instance when you are done with `client.windowsInstances.delete(win.metadata.id)`.

## Chrome instances

A Chrome instance is one Chrome browser on Linux. Create one and wait until it is ready:

```ts
const chrome = await client.chromeInstances.create({
  wait: true,
  spec: { inactivityTimeout: '10m' },
});
```

Scripts drive the browser through the DevTools protocol, a WebSocket at `<status.apiUrl>/cdp` that
takes `status.token` as a Bearer `Authorization` header. With Playwright:

```ts
import { chromium } from 'playwright-core';

const browser = await chromium.connectOverCDP(chrome.status.apiUrl!.replace(/^http/, 'ws') + '/cdp', {
  headers: { Authorization: `Bearer ${chrome.status.token}` },
});
const page = browser.contexts()[0]!.pages()[0]!;
await page.goto('https://example.com');
```

People watch and control the same browser through `RemoteControl` from [`@limrun/ui`](https://github.com/limrun-inc/lim/tree/main/packages/ui),
given `status.endpointWebSocketUrl` and `status.streamToken`.

To drive the screen as a person would, create a client for the instance. It takes the mouse and
keyboard calls of the Windows client, records the screen, and opens URLs in the browser's tab:

```ts
const browser = await client.chromeInstances.createClient({ instance: chrome });
await browser.openUrl('https://example.com');
const recordingId = await browser.startRecording({ persist: true });
await browser.tap({ x: 640, y: 360 });
await browser.typeText('hello');
await browser.pressKey('enter');
const jpeg = await browser.screenshot();
await browser.stopRecording(recordingId, { localPath: './run.mp4' });
browser.disconnect();
```

Keep the browser away from sites with `blockedDomains` in the create `spec`, or change the list while
the instance runs. Each entry is an exact name or a `*.` wildcard for its subdomains:

```ts
await browser.setBlockedDomains(['facebook.com', '*.facebook.com']);
```

Persisted recordings stay listed with `client.chromeInstances.listRecordings(chrome.metadata.id)`
after the instance ends, until they expire.

Delete the instance when you are done with `client.chromeInstances.delete(chrome.metadata.id)`.

## Handling errors

When the library is unable to connect to the API,
or if the API returns a non-success status code (i.e., 4xx or 5xx response),
a subclass of `APIError` will be thrown:

<!-- prettier-ignore -->
```ts
const androidInstance = await client.androidInstances.create({ wait: true }).catch(async (err) => {
  if (err instanceof Limrun.APIError) {
    console.log(err.status); // 400
    console.log(err.name); // BadRequestError
    console.log(err.headers); // {server: 'nginx', ...}
  } else {
    throw err;
  }
});
```

Error codes are as follows:

| Status Code | Error Type                 |
| ----------- | -------------------------- |
| 400         | `BadRequestError`          |
| 401         | `AuthenticationError`      |
| 403         | `PermissionDeniedError`    |
| 404         | `NotFoundError`            |
| 422         | `UnprocessableEntityError` |
| 429         | `RateLimitError`           |
| >=500       | `InternalServerError`      |
| N/A         | `APIConnectionError`       |

### Retries

Certain errors will be automatically retried 2 times by default, with a short exponential backoff.
Connection errors (for example, due to a network connectivity problem), 408 Request Timeout, 409 Conflict,
429 Rate Limit, and >=500 Internal errors will all be retried by default.

You can use the `maxRetries` option to configure or disable this:

<!-- prettier-ignore -->
```js
// Configure the default for all requests:
const client = new Limrun({
  maxRetries: 0, // default is 2
});

// Or, configure per-request:
await client.androidInstances.create({
  maxRetries: 5,
});
```

### Timeouts

Requests time out after 5 minutes by default. You can configure this with a `timeout` option:

<!-- prettier-ignore -->
```ts
// Configure the default for all requests:
const client = new Limrun({
  timeout: 20 * 1000, // 20 seconds (default is 5 minutes)
});

// Override per-request:
await client.androidInstances.create({
  timeout: 5 * 1000,
});
```

On timeout, an `APIConnectionTimeoutError` is thrown.

Note that requests which time out will be [retried twice by default](#retries).

## Auto-pagination

List methods in the Limrun API are paginated.
You can use the `for await … of` syntax to iterate through items across all pages:

```ts
async function fetchAllAndroidInstances(params) {
  const allAndroidInstances = [];
  // Automatically fetches more pages as needed.
  for await (const androidInstance of client.androidInstances.list()) {
    allAndroidInstances.push(androidInstance);
  }
  return allAndroidInstances;
}
```

Alternatively, you can request a single page at a time:

```ts
let page = await client.androidInstances.list();
for (const androidInstance of page.items) {
  console.log(androidInstance);
}

// Convenience methods are provided for manually paginating:
while (page.hasNextPage()) {
  page = await page.getNextPage();
  // ...
}
```

## Advanced Usage

### Accessing raw Response data (e.g., headers)

The "raw" `Response` returned by `fetch()` can be accessed through the `.asResponse()` method on the `APIPromise` type that all methods return.
This method returns as soon as the headers for a successful response are received and does not consume the response body, so you are free to write custom parsing or streaming logic.

You can also use the `.withResponse()` method to get the raw `Response` along with the parsed data.
Unlike `.asResponse()` this method consumes the body, returning once it is parsed.

<!-- prettier-ignore -->
```ts
const client = new Limrun();

const response = await client.androidInstances.create({ wait: true }).asResponse();
console.log(response.headers.get('X-My-Header'));
console.log(response.statusText); // access the underlying Response object

const { data: androidInstance, response: raw } = await client.androidInstances
  .create({ wait: true })
  .withResponse();
console.log(raw.headers.get('X-My-Header'));
console.log(androidInstance.metadata);
```

### Logging

> [!IMPORTANT]
> All log messages are intended for debugging only. The format and content of log messages
> may change between releases.

#### Log levels

The log level can be configured in two ways:

1. Via the `LIMRUN_LOG` environment variable
2. Using the `logLevel` client option (overrides the environment variable if set)

```ts
import Limrun from '@limrun/api';

const client = new Limrun({
  logLevel: 'debug', // Show all log messages
});
```

Available log levels, from most to least verbose:

- `'debug'` - Show debug messages, info, warnings, and errors
- `'info'` - Show info messages, warnings, and errors
- `'warn'` - Show warnings and errors (default)
- `'error'` - Show only errors
- `'off'` - Disable all logging

At the `'debug'` level, all HTTP requests and responses are logged, including headers and bodies.
Some authentication-related headers are redacted, but sensitive data in request and response bodies
may still be visible.

#### Custom logger

By default, this library logs to `globalThis.console`. You can also provide a custom logger.
Most logging libraries are supported, including [pino](https://www.npmjs.com/package/pino), [winston](https://www.npmjs.com/package/winston), [bunyan](https://www.npmjs.com/package/bunyan), [consola](https://www.npmjs.com/package/consola), [signale](https://www.npmjs.com/package/signale), and [@std/log](https://jsr.io/@std/log). If your logger doesn't work, please open an issue.

When providing a custom logger, the `logLevel` option still controls which messages are emitted, messages
below the configured level will not be sent to your logger.

```ts
import Limrun from '@limrun/api';
import pino from 'pino';

const logger = pino();

const client = new Limrun({
  logger: logger.child({ name: 'Limrun' }),
  logLevel: 'debug', // Send all messages to pino, allowing it to filter
});
```

### Making custom/undocumented requests

This library is typed for convenient access to the documented API. If you need to access undocumented
endpoints, params, or response properties, the library can still be used.

#### Undocumented endpoints

To make requests to undocumented endpoints, you can use `client.get`, `client.post`, and other HTTP verbs.
Options on the client, such as retries, will be respected when making these requests.

```ts
await client.post('/some/path', {
  body: { some_prop: 'foo' },
  query: { some_query_arg: 'bar' },
});
```

#### Undocumented request params

To make requests using undocumented parameters, you may use `// @ts-expect-error` on the undocumented
parameter. This library doesn't validate at runtime that the request matches the type, so any extra values you
send will be sent as-is.

```ts
client.androidInstances.create({
  // ...
  // @ts-expect-error baz is not yet public
  baz: 'undocumented option',
});
```

For requests with the `GET` verb, any extra params will be in the query, all other requests will send the
extra param in the body.

If you want to explicitly send an extra argument, you can do so with the `query`, `body`, and `headers` request
options.

#### Undocumented response properties

To access undocumented response properties, you may access the response object with `// @ts-expect-error` on
the response object, or cast the response object to the requisite type. Like the request params, we do not
validate or strip extra properties from the response from the API.

### Customizing the fetch client

By default, this library expects a global `fetch` function is defined.

If you want to use a different `fetch` function, you can either polyfill the global:

```ts
import fetch from 'my-fetch';

globalThis.fetch = fetch;
```

Or pass it to the client:

```ts
import Limrun from '@limrun/api';
import fetch from 'my-fetch';

const client = new Limrun({ fetch });
```

### Fetch options

If you want to set custom `fetch` options without overriding the `fetch` function, you can provide a `fetchOptions` object when instantiating the client or making a request. (Request-specific options override client options.)

```ts
import Limrun from '@limrun/api';

const client = new Limrun({
  fetchOptions: {
    // `RequestInit` options
  },
});
```

#### Configuring proxies

To modify proxy behavior, you can provide custom `fetchOptions` that add runtime-specific proxy
options to requests:

**Node** <sup>[[docs](https://github.com/nodejs/undici/blob/main/docs/docs/api/ProxyAgent.md#example---proxyagent-with-fetch)]</sup>

```ts
import Limrun from '@limrun/api';
import * as undici from 'undici';

const proxyAgent = new undici.ProxyAgent('http://localhost:8888');
const client = new Limrun({
  fetchOptions: {
    dispatcher: proxyAgent,
  },
});
```

**Bun** <sup>[[docs](https://bun.sh/guides/http/proxy)]</sup>

```ts
import Limrun from '@limrun/api';

const client = new Limrun({
  fetchOptions: {
    proxy: 'http://localhost:8888',
  },
});
```

**Deno** <sup>[[docs](https://docs.deno.com/api/deno/~/Deno.createHttpClient)]</sup>

```ts
import Limrun from 'npm:@limrun/api';

const httpClient = Deno.createHttpClient({ proxy: { url: 'http://localhost:8888' } });
const client = new Limrun({
  fetchOptions: {
    client: httpClient,
  },
});
```

## Semantic versioning

This package generally follows [SemVer](https://semver.org/spec/v2.0.0.html) conventions, though certain backwards-incompatible changes may be released as minor versions:

1. Changes that only affect static types, without breaking runtime behavior.
2. Changes to library internals which are technically public but not intended or documented for external use. _(Please open a GitHub issue to let us know if you are relying on such internals.)_
3. Changes that we do not expect to impact the vast majority of users in practice.

We take backwards-compatibility seriously and work hard to ensure you can rely on a smooth upgrade experience.

We are keen for your feedback; please open an [issue](https://www.github.com/limrun-inc/lim/issues) with questions, bugs, or suggestions.

## Requirements

TypeScript >= 4.9 is supported.

The following runtimes are supported:

- Web browsers (Up-to-date Chrome, Firefox, Safari, Edge, and more)
- Node.js 20.9.0 or later ([non-EOL](https://endoflife.date/nodejs)) versions. Before 20.18.1, npm warns that the `undici` dependency expects a newer Node.js, and yarn 1 needs `--ignore-engines`.
- Deno v1.28.0 or higher.
- Bun 1.0 or later.
- Cloudflare Workers.
- Vercel Edge Runtime.
- Jest 28 or greater with the `"node"` environment (`"jsdom"` is not supported at this time).
- Nitro v2.6 or greater.

Note that React Native is not supported at this time.

If you are interested in other runtime environments, please open or upvote an issue on GitHub.

## Contributing

See [the contributing documentation](https://github.com/limrun-inc/lim/blob/main/CONTRIBUTING.md).
