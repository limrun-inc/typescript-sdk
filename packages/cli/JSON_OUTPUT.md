# CLI JSON contract

Use `--json` for automation on commands whose help lists that flag. JSON output is a public CLI interface. Preserve existing field names, types, and meanings when changing a command. Additive fields are allowed; consumers should ignore fields they do not use. Removing or renaming a field requires a documented compatibility change.

## Transport and exit status

- Non-streaming commands write one JSON value to stdout. List commands return arrays, including `[]` for no results. Resource commands retain their API/SDK response fields, rather than rendering table cells as strings.
- Log streams, foreground builds and app launches, `sync --watch`, `tunnel run`, `xcode test`, and `ios xctest` write newline-delimited JSON. Each line is a complete JSON value. Newlines inside strings are escaped.
- Commands that hold a connection, such as `android connect`, device tunnels, reverse tunnels, and RBE, write their readiness result and stay running. Creation with `--rm` also stays running after its instance response. JSON changes output, not lifecycle.
- Human messages and SDK diagnostics never go to stdout in JSON mode. Diagnostics may appear on stderr. `--quiet --json` has the same JSON result as `--json`.
- Check the process exit status. Nonzero means failure. Execution commands can return a structured result with a nonzero `exitCode` or `code`; receiving JSON alone does not mean success. A failed mutation does not emit a success acknowledgement.
- CLI, validation, and API errors emit `{"error":{"code":"CLI_ERROR","message":"..."}}` on stderr. A specific error code replaces `CLI_ERROR` when available; HTTP errors also include numeric `status`. iOS, macOS and Windows device commands use the instance's code, such as `no_focused_element`, `element_not_found`, `action_failed`, or `timeout` from `ax wait-for`, and iOS `type`, `ax set-value` and `press-key` add `written`: `none` when nothing reached the app, `unknown` when input had started. stderr may also contain diagnostics, so do not parse the whole stream as one JSON document. Explicit process exits after an execution result preserve the exit status without adding another result.
- Instance `create --quiet` prints only the instance ID. A blank ID, such as an empty `--id ""`, is an error, so a script whose create failed never acts on another instance.
- Pass the CLI's `--json` before `--`. Flags after `--` belong to the invoked tool. Interactive commands such as `login` reject `--json` when their help omits it.

## Install an app

For local files, `lim ios install` and `lim android install` show progress automatically when stdout and stderr are terminals and `CI` is unset or empty.

Use `--json` for just the final result on stdout. Add `--progress` to follow updates on stderr, even in CI or when redirecting output. `--quiet` always suppresses progress.

The upload reaches 100% when storage accepts the file. Wait for exit code 0 before launching the app.

## Run an app

`lim run --json` writes one object after the app launches. For iOS, macOS and Android, the object contains `platform` and `streamUrl`. Treat the URL as sensitive because it can include a signed token. For Windows, the object contains `platform`, `instanceId` and `consoleUrl`.

Pass `--id` to target a running instance. Check the exit status before reading the result. If installation fails, the CLI reports the error on stderr.

## Identity

`lim whoami` prints JSON by default, including the API-reported `type`,
`organization` with `id` and `displayName`, and `permissions`. For user sessions,
it includes `user` with `id` and `email`, and `memberships` with `organizationId`,
`role`, and `permissions` for each membership. Only fields reported by the API
are included. An empty permission array means no grants. Explicit `--json`
produces the same output.

## Workload identity

`lim login --json` emits an `approval_required` event with `url`, `phrase`, `expiresAt`,
and `workloadIdentityHint`. Show the user the link, phrase, and hint together.
The hint explains the admin default for CI/CD setup. The `logged_in` event confirms
sign-in only. It does not indicate which permissions the user approved.

`lim permissions list --json` returns an array of resources with actions, targets, examples,
`nameActions`, `apiKeyActions`, and `workloadIdentityActions`. An empty action array means that
credential cannot grant the resource. `permissions describe RESOURCE` returns one entry.
`permissions validate GRANT` checks syntax offline and reports credential compatibility.
The server checks authority and evaluates claim templates.

`lim workload-identity setup PROVIDER --json` returns the organization ID, provider, binding,
actions taken, binding ID and instructions. With `--dry-run`, the result describes the plan,
including `requiresUpdate` and the previous binding if one exists. A new binding has no ID yet.
No write occurs during a preview. Provider and binding list commands return arrays. Get, create
and update return a resource. Binding writes also return instructions. Delete returns
`{"ok":true,"id":"..."}`. Use `binding instructions ID` to retrieve the audience and instructions.

On failure, check stderr for `error.suggestions`. A partial setup may include `error.providerId`
or `error.bindingId`. If setting the GitHub variable fails, the binding remains saved.

## Instance and asset resources

| Commands                                                                          | JSON result                                                                                                                               |
| --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `android create`, `ios create`, `xcode create`, `gradle create`, `windows create` | The created instance resource, including `metadata`, `spec`, and `status`. Existing attachment fields on iOS/Xcode creation are retained. |
| `android get`, `ios get`, `gradle get`, `windows get`                             | The instance resource. With no explicit or remembered instance, the existing fallback returns the corresponding list.                     |
| `xcode get`                                                                       | The existing resolved Xcode target fields plus `simulator` status.                                                                        |
| `chrome create`, `chrome get`                                                     | The instance resource and, while the instance runs, a top-level `cdpUrl`. `chrome get` has the same list fallback as the other `get`s.    |
| Instance `list` commands                                                          | Array of instance resources.                                                                                                              |
| Instance `delete`, `asset delete`, `tunnel delete`                                | `{"ok":true,"id":"..."}`. The ID identifies the resource deleted. Instance deletion remains idempotent for an already-missing instance.   |
| `asset push`                                                                      | The uploaded asset resource, including `id`, `name`, and any API-provided expiry and URLs.                                                |
| `asset list`                                                                      | Array of asset resources.                                                                                                                 |
| `asset pull`                                                                      | `{"localPath":"/absolute/path","bytes":123}`.                                                                                             |

`assets` aliases use the same contract as `asset`.

Compatibility change: instance creation commands omit `status.signedStreamUrl` from JSON output, including nested instances created with `ios create --xcode` and `xcode create --ios`. Other resource fields and attachment results retain their meanings. Creation includes a top-level `consoleUrl` in JSON, also on nested created instances. Device URLs open the authenticated console; Gradle URLs open its builds page. iOS and Android creation open the Console URL by default. `--no-open`, `--quiet`, and `--json` suppress browser opening.

Chrome creation has no `consoleUrl`. `cdpUrl` is the Chrome DevTools Protocol WebSocket of the instance, which takes `status.token` as a Bearer `Authorization` header.

Android creation returns the same instance resource with or without `--connect`. The default still starts a background ADB tunnel. `--no-connect` skips it; JSON mode suppresses browser opening. Foreground connection modes return the resource after starting the tunnel, before waiting for shutdown.

```sh
lim android create --hard-timeout=10m --json > instance.json
jq -r '.metadata.id' instance.json

# Create without starting a local ADB tunnel.
lim android create --hard-timeout=10m --no-connect --json > instance.json
lim android connect --id "$(jq -r '.metadata.id' instance.json)"

lim asset push ./app.apk --json | jq -r .id
```

Instance responses include access credentials. Store them with the same care as API responses.

`xcode detach-simulator` and `gradle detach-emulator` return the sandbox's attachment status with `attached: false`. The response retains any latest-build fields from the daemon. Repeated detach requests succeed.

## Support tickets

`lim support create --json` prints the created ticket object, including its `id`, `organizationId`, `kind`, `status`, `subject`, and `createdAt`.

## Device actions and files

Existing JSON-enabled device commands keep their existing response shapes. In particular, element trees, selectors, device info, app lists, microphone operations, proxy operations, and file operations retain their API/SDK fields. Windows element-tree nodes carry UI Automation's property names, such as `ControlType`, `Name`, `AutomationId` and `ClassName`, with Limrun's `actions`, `frame` and `children`.

| Commands                                              | JSON result                                                                                                                                                                                                              |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| iOS/Android `tap`                                     | `{ok:true, instanceId, x, y}`; iOS adds `display` when explicitly selected.                                                                                                                                              |
| iOS/Android `type`                                    | `{ok:true, instanceId, textLength}`; iOS adds `enter` and `requireFocus`, Android adds `target` when selected. `textLength` counts UTF-16 code units; input text is not echoed.                                          |
| iOS/Android `press-key`                               | `{ok:true, instanceId, key, modifiers}`. `modifiers` is an array, empty when none were requested.                                                                                                                        |
| iOS/Android `scroll`                                  | `{ok:true, instanceId, direction, amount}`; iOS adds requested `momentum`, `coordinate: [x,y]`, and `display`. Android adds `target` when selected.                                                                      |
| iOS/Android/Chrome `open-url`                         | `{ok:true, instanceId, url}`.                                                                                                                                                                                            |
| iOS/Android `terminate-app`                           | `{ok:true, instanceId, bundleId}` on iOS; `packageName` on Android.                                                                                                                                                      |
| Detached iOS/Android `launch-app`                     | `{ok:true, instanceId, bundleId, mode}` on iOS; `packageName` on Android. `mode` is the effective launch mode, including defaults. iOS adds `runtime` when requested. Environment values are not echoed.                 |
| iOS `swipe`                                           | `{ok:true, instanceId, from:[x,y], to:[x,y], durationMs}`; adds `display` when explicitly selected.                                                                                                                      |
| iOS `toggle-keyboard`                                 | `{ok:true, instanceId}`. The API does not report the resulting keyboard visibility.                                                                                                                                      |
| iOS `ax focused`                                      | `{instanceId, element, keyboard}`. `element` is the element-tree node that has focus, or `null`. `keyboard` is `{frame}` or `null`. A keyboard with no element means the focused input is under the keyboard.            |
| macOS/Windows `ax focused`                            | `{instanceId, element}`. `element` is the element-tree node that has keyboard focus, or `null`.                                                                                                                          |
| iOS `ax action`, `custom-action`, `scroll-page`       | `{element}`, the element acted on without its children, as in the element tree. iOS `ax increment` and `decrement` return `{elementLabel}`, as on macOS.                                                                 |
| iOS/macOS/Windows `ax wait-for`                       | `{element}`, the first match without its children, or `null` with `--gone`.                                                                                                                                              |
| macOS/Windows `ax` element actions                    | `{element}`, the element acted on without its children, from `action`, `custom-action` (macOS), `focus`, `select`, `expand`, `collapse`, `select-text`, `replace-text`, `window-frame` and `window-state`.               |
| macOS/Windows `ax find-text`                          | `{ranges}`. Each range is `{location, length}` in UTF-16 code units, with `frame` in screenshot pixels when the app reports one. Empty when nothing matched.                                                             |
| macOS/Windows `ax menu`                               | With titles, `{path, shortcut?}`: the titles as they matched. Without titles or with `--list`, the bare array of `{title, enabled, checked?, shortcut?, children}`.                                                      |
| Android `install`                                     | `{ok:true, instanceId, source}`. `source` is the supplied path, URL, or asset name; local uploads also include `assetId`. Returned after the instance reports successful installation.                                   |
| `ios install`                                         | Existing installation result, including the bundle ID when supplied by the SDK.                                                                                                                                          |
| iOS/Android/Chrome `blocklist add`, `remove`, `clear` | `{ok:true, instanceId, domains}`. `domains` is the blocklist in force afterwards, in canonical form; empty after `clear`.                                                                                                |
| iOS/Android/Chrome `blocklist list`                   | `{instanceId, domains}`.                                                                                                                                                                                                 |
| `android set-wifi-bandwidth`                          | `{ok:true, instanceId, downKbps:0, upKbps:1000}`. Only requested directions are included; zero clears that limit.                                                                                                        |
| iOS/Android/macOS/Windows/Chrome `record start`       | `{ok:true, instanceId, recording:true, quality, persist}`. Explicit retention adds `persistTtlSeconds`. iOS adds `touchIndicators`, `audio` and, when requested, `display`; macOS adds `audio`.                          |
| iOS/Android/macOS/Windows/Chrome `record stop`        | `{ok:true, instanceId, recording:false, localPath, uploaded}`. `uploaded` is true after a requested presigned upload completes.                                                                                          |
| iOS/macOS `speaker start`                             | `{ok:true, instanceId, speakerRecording:true, recordingId}`.                                                                                                                                                             |
| iOS/macOS `speaker stop`                              | `{ok:true, instanceId, speakerRecording:false, localPath}`. `localPath` is the downloaded WAV file.                                                                                                                      |
| `ios keychain save`                                   | The asset record returned by the API after the archive uploads.                                                                                                                                                          |
| `ios keychain restore`                                | `{durationMs:42}` after the keychain restores.                                                                                                                                                                           |
| `ios keychain reset`                                  | `{ok:true, instanceId}` after the keychain is wiped.                                                                                                                                                                     |
| `ios permission set`                                  | `{ok:true, instanceId, bundleId, service, status}`.                                                                                                                                                                      |
| `ios permission get`                                  | `{instanceId, bundleId, service, status}`. `status` is `granted`, `denied`, `limited` or `unset`.                                                                                                                        |
| `ios restart-services`                                | `{ok:true, instanceId, services}` once every service has restarted.                                                                                                                                                      |
| `ios set-orientation`                                 | `{ok:true, instanceId, orientation}` with the requested orientation.                                                                                                                                                     |
| `ios forward`                                         | `{"instanceId":"...","localHost":"127.0.0.1","localPort":8100,"remotePort":8100}` after the listener and remote connection are ready. The command stays running until interrupted.                                       |
| macOS/Windows `forward`                               | `{instanceId, localHost, localPort, remotePort}` once the listener is ready. Detached, the default, adds the background process `pid` and its `logPath`; with `--no-detach` the command stays running until interrupted. |
| macOS/Windows `ssh`                                   | `{id, user, port, command}`: the guest account, the local port and the ssh command to run. Detached, the default, adds `pid` and `logPath`.                                                                              |
| `ios argent`                                          | `{"instanceId":"...","deviceId":"ext:limrun-...:<udid>"}` once the simulator is offered to Argent. Argent's own output goes to stderr. The command stays running until interrupted.                                      |
| `android connect`                                     | `{"instanceId":"...","address":{"address":"127.0.0.1","port":12345}}` from the local tunnel. The command stays running.                                                                                                  |

Camera `play` on both platforms returns `{ok:true, instanceId, action:"play", localPath, loop}`. Camera `clear` returns `{ok:true, instanceId, action:"clear"}`. Existing `ok` and `loop` fields are retained.

`ios install-app` and `android install-app` remain aliases for `ios install` and `android install`, with identical output.

These action results identify the resolved instance, including when the CLI selected a remembered instance. Parameters describe the submitted action after it succeeds, not a separate observation of device state. Optional targeting fields are omitted when no override was supplied. Android `target` uses the SDK shape: `{x,y}` or `{selector:{resourceId, text, ...}}`.

Direct WebSocket connections and background session connections have the same command output contract.

## Builds, execution, sync, and logs

| Commands                                                                               | JSON result                                                                                                                                                                                                                                                                                                                                                                    |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Foreground `xcode build`, `gradle build`                                               | NDJSON `{type:"stdout",line}` and `{type:"stderr",line}` events, followed by `{type:"result",instanceId,...SDK execution result}`. The result retains `execId`, `status`, `exitCode`, artifact/store fields, `timedOut`, and `incomplete`.                                                                                                                                     |
| `xcode build --detach`, `gradle build --detach`                                        | Existing `instanceId`, `execId`, `consoleUrl`, `logsCommand`, and optional `webhookUrl`. Acceptance does not mean completion.                                                                                                                                                                                                                                                  |
| Xcode/Gradle `run`, `tools`, `tools install`, mise `use`                               | SDK execution result plus captured `stdout` and `stderr` strings. Mixed `xcode use xcode@... node@...` adds the Xcode selection under `xcode`. Xcode-only selection keeps its existing selection response.                                                                                                                                                                     |
| iOS `simctl`, `lldb`, `xcrun`, `xcodebuild`, `defaults`, `notify`; Android `adb-shell` | Existing tool execution response, with stdout, stderr, and the tool's `code` or `exitCode`.                                                                                                                                                                                                                                                                                    |
| `macos run`, `windows run`                                                             | SDK execution result plus captured `stdout` and `stderr` strings, as Xcode/Gradle `run`. The process exits with the command's exit code, or 1 for a nonzero code whose low 8 bits are zero.                                                                                                                                                                                    |
| `ios maestro`                                                                          | `{"exitCode":0}`; Maestro output goes to stderr.                                                                                                                                                                                                                                                                                                                               |
| iOS/Android/Xcode/Gradle `sync`                                                        | SDK sync result, such as `bytesSent`, and optional installed app fields. No watcher function is serialized.                                                                                                                                                                                                                                                                    |
| macOS/Windows `sync`                                                                   | SDK sync result with the guest folder as `destination`. With `--watch`, one SDK sync event per line as for the other platforms.                                                                                                                                                                                                                                                |
| macOS/Windows `push-file`, `pull`, `ls`, `delete-file`                                 | `push-file`: `{remotePath}`, the guest path written. `pull`: `{localPath, isDirectory}`. `ls`: the bare array of `{name, path, isDirectory, size?}`. `delete-file`: `{deleted}`, the path as given.                                                                                                                                                                            |
| `sync --watch`                                                                         | One SDK sync event per line, including `bytesSent`, `durationMs`, and optional installed app fields, for the initial sync and each update.                                                                                                                                                                                                                                     |
| Android `app-log` without `--follow`                                                   | Shell result containing `stdout`, `stderr`, and `exitCode`.                                                                                                                                                                                                                                                                                                                    |
| iOS `app-log` without `--follow`                                                       | `{"stdout":"..."}`.                                                                                                                                                                                                                                                                                                                                                            |
| Android `app-log --follow`                                                             | One API app-log capture record per line.                                                                                                                                                                                                                                                                                                                                       |
| iOS `app-log --follow`, Android `logcat`, iOS `syslog`                                 | One `{"line":"..."}` record per line.                                                                                                                                                                                                                                                                                                                                          |
| iOS and Android `perf`                                                                 | Array of the newest SDK `PerformanceSample` per app. With `--since`, per-app summaries with `cpuPercent.average`/`max`, `footprintBytes`, `maxFootprintBytes` (highest in the window), `threadCount`, Android's `frames` (`rendered`, `janky`, optional `slowestMs`) when frames were counted, and the samples in `series`. With `--follow`, one `PerformanceSample` per line. |
| iOS `perf-stacks`, `perf-memory`                                                       | The SDK `StackSample` (`bundleId`, `pid`, `durationSeconds`, `report`) and `MemoryReport` (`bundleId`, `pid`, `footprintBytes`, `peakFootprintBytes`, optional `leakCount` and `leakedBytes`, and the `leaks`, `heap` and `regions` report texts).                                                                                                                             |
| Android `perf-memory`                                                                  | The SDK `MemoryReport`: `bundleId`, `pid`, `footprintBytes`, `peakFootprintBytes`, the `report` text, and optional `openActivities`, `javaHeap` and `nativeHeap` (`sizeBytes`, `allocatedBytes`) and `objects` (`activities`, `views`, `viewRoots`, `contexts`, `webViews`).                                                                                                   |
| Android `perf-heap`                                                                    | `{"localPath":"/absolute/path","bytes":123}`.                                                                                                                                                                                                                                                                                                                                  |
| Foreground iOS/Android `launch-app`                                                    | The detached launch fields with `type:"launched"` instead of `ok`; iOS log events use `{type:"log",line}`, and each main-thread hang sample and hang end uses `type:"hang"` and the SDK app-hang fields. Exit events use `type:"exit"` and the SDK app-exit fields; Android includes its log tail in `logs`.                                                                   |
| `xcode test`                                                                           | Existing XCTest event records followed by the terminal `{exitCode, resultBundle?, timedOut?, incomplete?}` record. `resultBundle` is the absolute local path of the downloaded `.xcresult` when `--result-bundle` was given; it is present for failed tests too.                                                                                                               |
| `ios xctest`                                                                           | One XCTest event record per line: `{type:"case",...}` for each finished test, then `{type:"summary",passed,failed,planFinished,error?}`. A run that died sends no summary. The exit status is 0 only when the summary reports a finished plan without failures, and 65 otherwise.                                                                                              |
| Xcode/Gradle `logs`                                                                    | Existing collected execution-log response.                                                                                                                                                                                                                                                                                                                                     |

Foreground builds also emit `{type:"command",line}` for each executed command received from the SDK. The `line` contains the command without the `$ ` prefix used in human output.

Foreground build output events preserve the order received from the SDK and identify the original stream. Lines are not buffered until the build ends. Empty lines remain empty strings, and embedded newlines are escaped. Once execution returns, exactly one `result` event ends the stream, including for failed and timed-out executions. A CLI/API failure before an execution result is available emits an error on stderr instead. `--detach` retains its single acknowledgement object.

A `timedOut` execution result means the client stopped waiting. The remote execution may still be running. Inspect `incomplete` and follow its logs instead of assuming that retrying is harmless.

```sh
lim gradle build . --json > build.ndjson 2> diagnostics.log
jq 'select(.type == "result")' build.ndjson
jq -r 'select(.type == "stdout" or .type == "stderr") | .line' build.ndjson
lim ios syslog --json | jq --unbuffered -r .line
lim xcode sync . --watch --json | jq --unbuffered .bytesSent
```

## Sessions and tunnels

| Commands                                                              | JSON result                                                                                                                                       |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `session start`                                                       | `{"instanceId":"...","running":true,"alreadyRunning":false}`.                                                                                     |
| `session stop`                                                        | `{"stopped":["instance-id"]}`. Empty if nothing was running; `--all` produces one array, not one response per session. Ambiguous selection fails. |
| `session status`                                                      | Existing array of session status objects.                                                                                                         |
| Device tunnel start/status/stop, `ios reverse`                        | Existing readiness/status/stop responses. `status` exits with 1 when no tunnel is active.                                                         |
| `tunnel run`                                                          | One SDK connector event per line.                                                                                                                 |
| Private tunnel create/list/update/rotate                              | Existing API tunnel responses and token fields.                                                                                                   |
| `proxy create`, `proxy update`, `proxy list`                          | The API proxy object, or an array of them for `list`. Secrets appear as IDs, never values. `proxy delete` prints `{"ok":true,"id":"..."}`.        |
| `xcode rbe`                                                           | Existing readiness result. An already-running tunnel returns its stored process fields plus `running: true`.                                      |
| `xcode rbe --stop`                                                    | `{"stopped":false}` if none is running; otherwise `{stopped:true, forced, instanceId, pid}`.                                                      |
| `xcode rbe upload`, version selection, set-instance, `skills install` | Existing structured results are unchanged.                                                                                                        |
| `skills sync`                                                         | `{results:[{skill, path, status}]}`, where `status` is `updated`, `unchanged`, `edited`, `newer` or `npx`.                                        |

## Saved secret bindings

`lim <product> set env-from-secret --json` returns `{instanceId, envFromSecret}`. For Xcode and Gradle, `set file-from-secret --json` returns `{instanceId, fileFromSecret}`. Both maps contain the resulting complete saved bindings, with secret names normalized to `name/<name>` or retained as TIDs. `--unset` and `--clear` return the remaining map, including `{}` when empty. Values and file contents are never included.

## Maintaining the contract

Changes must keep JSON stdout free of human text on success, failure, empty results, daemon and direct connections, and foreground and detached paths. Use `outputJson` for finite results, `outputEvent` for streams, and `outputResult` for data with a human-readable alternative. Do not use plain logging or inherited child stdout for JSON results. Configure SDK clients so their informational logging cannot reach stdout.

The CLI tests exercise response shapes, stream framing, both device transports, default Android creation, foreground and detached behavior, failures, and the executable's error handling. Add a contract test when adding a new JSON branch or changing a response.

## Access tokens

| Command               | JSON result                                                                |
| --------------------- | -------------------------------------------------------------------------- |
| `access-token create` | The API response, including `id`, `token`, `permissions`, and `expiresAt`. |
| `access-token revoke` | `{"ok":true,"id":"..."}` after successful revocation.                      |

`access-token create --quiet` prints only the token. `access-token revoke` accepts either the ID or the
token value, extracting its `jti`. Its JSON result always contains the resolved ID, never the token.

## Secret store

`secret create`, `secret get NAME`, and `secret update` return metadata with
`id`, `name`, `type`, `organizationId`, `metadata`, `state`, `storageLocation`, and
`createdAt`. They never include a value. `secret get` without a target, also available
as `secret list`, returns `{secrets: [...]}` for the requested page.

`secret write` and `secret delete` return `{ok: true, target}`. `secret read --json`
returns `{encoding: "base64", data: "..."}`, preserving binary values. With
`--output PATH`, it returns `{ok: true, target, path}` after creating the file instead
of including the value. `secret read` without `--json` writes raw bytes with no
added newline.
