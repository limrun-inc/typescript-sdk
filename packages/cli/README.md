# lim

The official command-line interface for [Limrun](https://limrun.com) — create and control cloud mobile sandboxes for Android, iOS, and Xcode.

## Check your identity

Run `lim whoami` to see the identity, organization, and permissions reported by
Limrun as JSON. API keys, access tokens, and workload identities are supported.

For workload identity federation, configure the binding and either a token file or the token:

```bash
unset LIM_API_KEY
export LIMRUN_WORKLOAD_IDENTITY_BINDING_ID=binding_REPLACE_WITH_BINDING_ID
export LIMRUN_WORKLOAD_IDENTITY_TOKEN_FILE=/var/run/identity/token
# or: export LIMRUN_WORKLOAD_IDENTITY_TOKEN="$ID_TOKEN"
lim whoami
```

If your platform's egress proxy adds the JWT to requests for `sts.limrun.com` in the
`X-Limrun-Subject-Token` header, set `LIMRUN_WORKLOAD_IDENTITY_TOKEN_INJECTED=true` instead of a
token or file. Point `NODE_EXTRA_CA_CERTS` at the proxy's certificate authority if it terminates TLS.

The CLI exchanges the JWT for a Limrun token and renews before expiry, reading the file
again each time. A token in `LIMRUN_WORKLOAD_IDENTITY_TOKEN` is used as is, so commands
fail once that JWT expires. The token takes precedence over the file.

An explicit `--api-key` or a `LIM_API_KEY` you export in the shell takes precedence over
workload identity. When the environment supplies a workload identity, the CLI ignores
API keys in project files and the saved login.

The exchange goes to `https://sts.limrun.com` unless `LIMRUN_STS_BASE_URL` or `STS_URL` names
another token service; inside a Limrun instance, `STS_URL` is set to the instance's region.
See [workload identity federation](https://docs.limrun.com/docs/platform/workload-identity-federation)
for provider and binding setup.

## Workload permissions

Workload permissions control which resources an instance can access. Assets are
the first supported resource type. Commands that create instances send an explicit
`spec.role.permissions` list.
It is empty unless you supply `--permission` or request a named build upload:

```bash
lim xcode build . --upload releases/app.ipa
lim gradle build . --upload releases/app.apk
lim xcode sync . --permission 'asset:name/releases/*:upload'
lim ios create --permission 'asset:name/fixtures/*:read'
```

`--upload` and RBE's `--auto-upload` add the target's create, upload, and update
permissions automatically; no `--permission` is needed for the upload itself.
If you supply `--permission`, those extra grants are added to the upload grants.
The daemon uploads to that concrete target
after building. No client-side upload URL request is needed. Automatic upload
names cannot contain `*` or `?`; use `--permission` for intentional patterns.
Delegating a pattern requires `asset:*:<verb>` or broader authority for that verb.

Repeat `--permission` to add grants at creation. It is available on all four
`create` commands, `run`, Xcode build/test/sync/RBE, and Gradle build/sync.
`--reuse-if-exists` matches labels, regardless of the requested permissions.
A reused instance keeps its existing role; `--permission` applies only if a new
instance is created.

`lim xcode create` also gives the sandbox an iOS folder of its own, so
`xcrun simctl create` works inside it. The folder sits in your home folder
`users/<your ID>` when your login or key holds it, otherwise in `shared` when
it holds that or every iOS instance, otherwise in the one folder your key may
create iOS instances in. The sandbox is named after that folder, for example
`shared/xcode-4f2a9c1e`, and its simulators land inside it. The CLI does this
only when you pass no `ios:` permission and hold `all` on that folder; otherwise
pass one yourself, for example `--permission 'ios:name/ci/*:all'`.

A later `build --upload` keeps your prepared instance. The CLI reads its live
permissions and adds create/upload/update for the exact asset name using a
conditional update. It preserves other permissions and retries concurrent changes.
Your credentials must control the instance and allow delegation of the resulting role.
RBE `--auto-upload` adds permissions when the tunnel starts; manual RBE uploads add
them before uploading. Build daemons request fresh workload credentials for every
permission-based upload. The CLI never passes your credentials to the build daemon.
Removed grants remain usable by already-issued tokens until expiry, up to ten minutes;
signed URLs retain their own expiry. Instance selection still uses labels alone.
Auxiliary simulators receive an empty list; `ios create --xcode` gives both newly
created workloads the requested permissions.

`--signed-upload-url` remains supported and adds no workload permissions.
Direct client uploads (`asset push`) and the keychain signed-URL flow continue to
use the caller's credentials.

## Installation

Installing through npm or npx requires Node.js 20.9.0 or later. Before 20.18.1, npm warns that the `undici` dependency expects a newer Node.js; the CLI still works.

```bash
# npm
npm install -g lim

# npx (no install)
npx lim <command>
```

### DotSlash (standalone, no Node.js required)

Every `lim-v*` [GitHub release](https://github.com/limrun-inc/typescript-sdk/releases) includes a [DotSlash](https://dotslash-cli.com/) file named `lim`. It is a small text file you can commit to your repository; the first time it runs, DotSlash fetches, verifies, and caches a self-contained `lim` build (with a bundled Node.js runtime) for your platform. Linux, macOS, and Windows are supported, each on x86_64 and arm64.

With [`dotslash` on your `PATH`](https://dotslash-cli.com/docs/installation/), on macOS and Linux:

```bash
curl -LOSf https://github.com/limrun-inc/typescript-sdk/releases/download/lim-v0.32.1/lim
chmod +x lim
./lim --version
```

Windows does not use shebangs, so invoke the file through `dotslash` explicitly (`dotslash lim --version`) or create a sibling `lim.bat` containing `@dotslash.exe "%~dpn0" %*` as described in [DotSlash on Windows](https://dotslash-cli.com/docs/windows/).

The same releases also carry the underlying per-platform tarballs (e.g. `lim-v0.32.1-<sha>-darwin-arm64.tar.gz`) if you prefer to extract one manually and run `lim/bin/lim` (`lim\bin\lim.cmd` on Windows) directly.

### Migrating from `@limrun/cli`

`lim` is the canonical npm package for the Limrun CLI. If you already installed the older scoped package, remove it before installing `lim` so npm does not hit a global `lim` binary conflict:

```bash
npm uninstall -g @limrun/cli
npm install -g lim
```

If you already have the `lim` package installed globally, update it with:

```bash
npm install -g lim
```

## Authentication

```bash
# Log in via browser (stores API key in ~/.lim/config.yaml)
lim login

# Or provide an API key directly
lim --api-key <YOUR_KEY> android list

# Or use an environment variable
export LIM_API_KEY=<YOUR_KEY>
lim android list

# Log out (removes stored API key)
lim logout
```

The CLI stores configuration in `~/.lim/config.yaml`. This file is compatible with the Go-based `lim` CLI — if you've already logged in with the Go version, the TypeScript CLI will use the same credentials.

## Store authentication

Connect your store accounts once on your own computer:

```bash
lim ios apple auth
lim android play auth
```

Apple sign-in prompts for your Apple Account password and verification code in
the terminal and changes nothing in your account. The Apple password is never
saved. After you sign in, a background `lim` process keeps the Apple session open for
15 minutes, so other `lim ios apple` commands run without asking again, from
any shell your user opens on that computer, including an agent's non-interactive
shell. The session stays in that process's memory and is never saved. Commands
reach it through a socket in a folder only your user can open: the per-user
temporary folder on macOS, `/run/user/<uid>` on Linux, or `/tmp/lim-apple-<uid>`
when neither exists. On Windows they use a named pipe. Pass `--account` with another Apple Account to
sign in again as that account.

Builds sign and upload with an App Store Connect API key saved in your
organization's Limrun secrets. Create one with:

```bash
lim ios apple create-api-key --team-id <team> --nickname "Lim CLI" --role ADMIN
```

It saves the key as the secret `<team>/APP_STORE_CONNECT_API_KEY`, which builds
for that team find themselves, and prints the secret name. Pass `--secret-name`
to save it under another name. You must be an administrator of the Apple team.

Google sign-in uses the bundled Limrun Desktop OAuth client. Run the command on
the same computer as your browser. The signed-in account needs publishing access
to the app in Play Console. To use your own Desktop app client, pass
`--client-config /path/to/client_secret.json`.

The commands save credentials as secrets in your Limrun organization, so they
need secret write permission. Apple keys are named
`<team>/APP_STORE_CONNECT_API_KEY` and the Google login `GOOGLE_PLAY_OAUTH`
(`--secret-name` picks another). Limrun keeps only descriptive metadata, such as
the key ID; values go directly to Google Secret Manager. Anyone allowed to read a
store secret can sign or publish with it, so keep store logins in a personal
organization or restrict who can read them. Remove a login with
`lim secret delete <name>`. To revoke it everywhere, revoke the Apple API key
with `lim ios apple revoke-api-key --id <key ID>`, or remove the Google OAuth
grant in your Google Account.

Builds use saved credentials when explicit credentials are absent:

```bash
lim xcode build . --upload-to-appstore
lim gradle build . --sign --upload-to-playstore
```

The build reads the saved credential itself, with the instance's own identity:
the CLI grants the instance `secret:<name>:read` and sends only the secret name,
so keys never come back to your computer. `--sign` creates the app's upload key
on first use as `<application-id>/ANDROID_UPLOAD_KEY`; `lim android play
generate-keystore` creates the same key ahead of time and `export-keystore`
writes it to files for Play App Signing enrollment.

`--upload-to-appstore` without signing flags signs with Apple cloud signing
(`--signing-method app-store-connect`), so you never manage certificates or
profiles. To sign with your own certificate instead, name stored secrets
explicitly: `--certificate-secret <team>/DISTRIBUTION` (saved by
`lim ios apple ensure-certificate`) and one `--provisioning-profile-secret
<team>/<uuid>` per bundle (saved by `lim ios apple save-profile`). Find them with
`lim ios apple secrets --bundle-id <bundle id>`. The CLI checks
from metadata that each profile allows the certificate, and never picks stored
certificates or profiles on its own.

For multiple saved Apple teams, pass `--team-id` on the build, or name the key
with `--asc-key-secret`. `--playstore-secret` names a Play credential, such as a
service account saved in the Console. Explicit `--asc-key-id` and `--asc-key`
credentials take precedence as a group, and the Google service-account and
access-token flags take precedence over the saved login. Store app records and
signing prerequisites still apply. Authentication itself does not create an app
listing or a build instance.

Check what is saved, how builds use each credential, and what is missing:

```bash
lim ios apple secrets --team-id YOUR_TEAM_ID --bundle-id com.example.app
lim android play secrets --application-id com.example.app
```

They read metadata only, never a value, and do not sign in to Apple or Google.
With `--json` they return `secrets` (each with a `usage` hint such as the build
flag to pass) and `missing` (each with the `command` that saves it), so scripts
and agents can tell whether a release can run before starting one.

Manage resources through the same command groups:

```bash
lim ios apple list-bundle-ids --team-id YOUR_TEAM_ID
lim ios apple create-app --bundle-id com.example.app --name "Example app"
lim android play publish --asset-name app-release.aab --package-name com.example.app
```

Use `lim ios apple --help` and `lim android play --help` for all actions. Apple
portal actions use a fresh interactive login; private downloads require an output
file. Play signing enrollment requires a Google-approved Console
OAuth scope. See the [store account guide](https://docs.limrun.com/docs/guides/store-authentication)
for resource actions, signing files, and scope requirements.

## Feedback and support

Send product feedback from the terminal, including before your first login.

```sh
lim feedback "Show the cache hit rate per target"
lim feedback "My login link expired" --guest --kind ticket --email me@example.com
```

The command prints a ticket reference. Signed-in requests appear under Support in your organization. Guest requests can receive staff replies by email after you reply to the confirmation message. Omit the email address for one-way feedback. Use `--request-id <uuid>` to retry the same submission.

Coding agents report problems with Limrun tools through `lim agent-feedback`. The Limrun team reads each report but does not reply.

```sh
lim agent-feedback "lim ios create failed twice with HTTP 500." --task "Create an iOS simulator" --kind broken --impact blocked --tool "lim ios create"
```

## Fast First Run

```bash
lim run
```

Run your project on iOS, macOS or Android with `lim run ios`, `lim run macos` or `lim run android`. Add `--id` to use a running instance. Xcode builds Apple apps and Gradle builds Android apps. If you omit the platform, the CLI detects the project and prefers iOS for a project with multiple targets.

For Android, a new Gradle sandbox can sign a debug build with a different key. If Android refuses the update, use a fresh emulator to keep the original app and its data. Uninstalling the previous app also removes its data.

For Windows, pass a downloadable MSI or unattended EXE installer. It runs with administrator rights in the VM. Use a trusted source. The installer must add a launchable app. If the app is already installed, use `lim windows list-apps` to find its ID and `lim windows launch-app` to open it.

```bash
lim run windows --install-url https://example.com/app.msi --id "$WINDOWS_ID"
lim run android --id "$ANDROID_ID" --json
```

## Global Flags

Most commands support these flags (exceptions: `lim skills install` does not take `--api-key` because it does not talk to the API):

| Flag                | Description                                                |
| ------------------- | ---------------------------------------------------------- |
| `--api-key <value>` | API key (also reads `LIM_API_KEY` env var)                 |
| `--json`            | Output as JSON instead of human-readable tables            |
| `--quiet`           | Suppress intermediate logs and print only the final result |
| `--help`            | Show help for any command                                  |

## Command Structure

Commands are organized by resource (noun-first), so you can discover everything available for a platform with `--help`:

```bash
lim ios --help       # All iOS commands
lim android --help   # All Android commands
lim xcode --help     # All Xcode commands
lim asset --help     # All asset commands
```

**Instance ID is optional** on interaction commands. When omitted, the CLI uses the last created instance of the matching type:

```bash
lim ios create                  # Creates ios_abc123, remembers it
lim ios screenshot test.png     # Uses ios_abc123 automatically
lim ios tap 100 200             # Still uses ios_abc123
lim session start               # Starts session for ios_abc123
```

You can always provide an ID explicitly to target a specific instance:

```bash
lim ios screenshot test.png --id ios_def456
```

For repeatable scripts and LLM agents, prefer explicit platform commands plus an explicit `--id` once you have it:

```bash
lim ios get ios_abc123 --json
lim ios screenshot screenshot.png --id ios_abc123
lim android tap --id android_abc123 100 200
```

This avoids relying on locally cached "last created" state and keeps the target platform explicit.

## Commands

- [Run](#run) — Get started with Limrun on your project or the sample app
- [iOS](#ios) — Create, manage, and interact with iOS instances
- [Android](#android) — Create, manage, and interact with Android instances
- [Proxies](#proxies): Send chosen domains, or all of a Mac's traffic, through your own proxy
- [Xcode](#xcode) — Create and manage Xcode sandbox instances
- [macOS](#macos) — Create and manage macOS virtual machines
- [Windows](#windows): Create, manage and drive Windows virtual machines
- [Chrome](#chrome): Create, drive and record Chrome browsers, which scripts can also drive over the Chrome DevTools Protocol
- [Assets](#assets) — Upload and download files (APKs, IPAs, etc.)
- [Sessions](#sessions) — Persistent connections for fast, interactive device control
- [Xcode Build Pipeline](#xcode-build-pipeline) — Sync code and run xcodebuild remotely
- [Bazel](#bazel): Build a Bazel workspace on Limrun's build plane
- [Skills](#skills) — Install Limrun skills for AI coding agents (Claude Code, Cursor, Codex)

---

### Run

`lim run` logs in if needed, then chooses the fastest useful path:

```bash
lim run
```

- In a clear native iOS project, it installs the Limrun iOS/Xcode skill into `.agents/skills/` and `.claude/skills/`.
- In a clear Expo project, it installs the Limrun iOS/Xcode and Expo skills into `.agents/skills/` and `.claude/skills/`.
- In a native Android project, it builds with Gradle and installs on an emulator. In a project with both Apple and Android targets, choose Android with `lim run android`.
- In a Mac-only project, it builds with Xcode and runs the app on macOS.
- Without a detected project or a platform choice, it asks which sample project you want to run — Swift (`limrun-inc/sample-native-app`), Expo 56 (`limrun-inc/sample-expo56-app`), or Bazel (`limrun-inc/sample-native-bazel-app`) — clones it, builds it with a Limrun iOS simulator + Xcode sandbox, and prints a simulator URL. Non-interactive sessions default to the Swift sample.

After setup, open your coding agent in the project and ask it to build and run the app with Limrun. For manual agent setup, install the skills with `npx -y skills add limrun-inc/skills -y`.

---

### iOS

```bash
lim ios create          # Create a new iOS instance
lim ios list            # List all ready iOS instances
lim ios get <ID>        # Get details of a specific instance
lim ios delete <ID>     # Delete an instance
lim ios attach-xcode    # Attach an Xcode target to the simulator
lim ios info            # Get device info from a running instance
```

#### Create Options

```bash
# Basic
lim ios create

# With specific device model
lim ios create --model ipad --rm

# A smaller screen: iPhone SE (3rd generation), which runs iOS 27
lim ios create --model iphone-se

# With a specific iOS version
lim ios create --os-version 27

# With pre-installed app from asset storage
lim ios create --install-asset my-app.ipa

# With an Xcode build sandbox created and attached
lim ios create --xcode

# Lock the simulator to an app after it first enters the foreground
lim ios create --force-bundle-id com.example.myapp

# Full options
lim ios create --jurisdiction us --display-name "CI Test" --label env=ci --rm
```

**Flags for `ios create`:**

| Flag                              | Description                                                                                                                                                                                       |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--rm`                            | Auto-delete the instance on exit (Ctrl+C)                                                                                                                                                         |
| `--model <value>`                 | Simulator model: `iphone`, `iphone-se`, `iphone-17e`, `iphone-16-pro-max`, `ipad-pro-13`, `iphone-duo`, `ipad`, `watch`                                                                           |
| `--os-version <26\|27>`           | iOS major version. iPhone and iPad run both; iPhone SE, iPhone 17e, iPhone Duo, iPhone 16 Pro Max, and iPad Pro 13-inch `27`; Watch `26`. Default: `26`, or `27` on the models that run only `27` |
| `--xcode`                         | Create an Xcode build sandbox and attach the simulator to it                                                                                                                                      |
| `--jurisdiction <us\|eu>`         | Jurisdiction the instance must be created in (hard constraint: creation fails when no region there has capacity)                                                                                  |
| `--region <value>`                | Deprecated. Region preference (e.g. `us-east1`), tried first and overflowing to other regions when full. Use `--jurisdiction`                                                                     |
| `--display-name <value>`          | Human-readable name                                                                                                                                                                               |
| `--label <key=value>`             | Labels (repeatable). Used for filtering and reuse                                                                                                                                                 |
| `--hard-timeout <duration>`       | Max lifetime (e.g. `1m`, `10m`, `3h`). Default: none                                                                                                                                              |
| `--inactivity-timeout <duration>` | Idle timeout. Default: `3m`                                                                                                                                                                       |
| `--force-bundle-id <bundle-id>`   | Lock to an app after it first enters the foreground                                                                                                                                               |
| `--reuse-if-exists`               | Return a running instance whose labels exactly match `--label`; needs at least one `--label`. Looked up in the region that handles the create                                                     |
| `--install <file>`                | Local file to install (auto-uploads, repeatable)                                                                                                                                                  |
| `--install-asset <name>`          | Asset name to install (repeatable)                                                                                                                                                                |
| `--install-url <url>`             | Signed download URL of an app to install (repeatable)                                                                                                                                             |

#### List and Filter

```bash
lim ios list                                   # Ready instances
lim ios list --all                             # All states
lim ios list --state creating                  # Filter by state
lim ios list --region us-east1                 # Filter by region
lim ios list --label-selector env=prod         # Filter by labels
lim ios list --json                            # JSON output
lim ios get <ID>                               # Single instance details
```

#### Device Interaction

All interaction commands accept an optional `--id`. When omitted, the last created iOS instance is used.

```bash
# Device info
lim ios info
lim ios info --json

# Screenshots
lim ios screenshot screenshot.png
lim ios screenshot app-store.png --format png --size full # Native pixel dimensions, opaque PNG

# Tapping
lim ios tap 100 200
lim ios ax tap --ax-label "Submit"
lim ios ax tap --ax-unique-id btn_ok

# Text input
lim ios type "Hello World"                # real key events, text delegates fire
lim ios type "search query" --enter
lim ios ax set-value "long text" --focused    # instant, no key events
lim ios ax set-value "user@example.com" --ax-unique-id email_field
lim ios press-key enter
lim ios press-key "@"
lim ios toggle-keyboard
lim ios ax focused                        # a keyboard with no element: the input is under the keyboard

# Scrolling and swiping
lim ios scroll down --amount 500
lim ios scroll down --amount 500 --momentum 0.4
lim ios scroll down --amount 500 --coordinate 200,400
lim ios swipe --from 200,300 --to 200,600

# Batch multiple actions in one call
lim ios perform --action type=tap,x=100,y=200 --action 'type=typeText,text=Hello World'
lim ios perform --action type=wait,durationMs=500 --action type=pressKey,key=enter
lim ios perform --file ./actions.yaml

# actions.yaml
- type: tap
  x: 100
  y: 200
- type: typeText
  text: "Hello World"

# Orientation and raw HID usages (page 12 usage 111 is Brightness Increment)
lim ios set-orientation landscape-right
lim ios set-orientation portrait-upside-down
lim ios perform --action type=usageDown,usagePage=12,usage=111 --action type=usageUp,usagePage=12,usage=111

# Privacy permissions, without the system prompt
lim ios permission set com.example.app camera granted
lim ios permission set com.example.app photos limited
lim ios permission set com.example.app notifications denied   # restarts SpringBoard
lim ios permission get com.example.app camera

# Keychain and system services
lim ios keychain reset
lim ios restart-services com.apple.SpringBoard com.apple.locationd com.apple.tccd com.apple.akd

# UI inspection. The old names element-tree, focused-element, tap-element and set-text still work.
lim ios ax tree
lim ios ax tree | jq '.'
lim ios ax tree --source xcuitest                 # bars, tab bars, keyboard and alerts as containers
lim ios ax tree --wait-for-idle-timeout-ms 3000   # wait for the screen to settle first
lim ios ax focused                                # where typed text goes

# Accessibility actions, without touches. A selector must match exactly one element.
lim ios ax action cancel --ax-label "Settings"    # press, increment, decrement, cancel or scrollToVisible
lim ios ax custom-action Delete --ax-label-contains "Invoice"   # one of the element's custom_actions
lim ios ax scroll-page down --type Table          # one page of the scroll view the element is in
lim ios ax increment --ax-label "Volume"          # Also decrement
lim ios ax wait-for --ax-label "Welcome" --timeout 20   # --gone waits until nothing matches

# Open URLs / deep links
lim ios open-url https://example.com
lim ios open-url myapp://settings

# Low-level simulator access
lim ios simctl -- listapps booted
lim ios xcrun -- --sdk iphonesimulator --show-sdk-version
lim ios xcodebuild -- -version
lim ios push-file ./fixtures/payload.json payload.json
lim ios ls Documents --bundle-id com.example.app --container-type data
lim ios pull-file Documents/photo.jpeg ./photo.jpeg --bundle-id com.example.app --container-type data
lim ios delete-file Documents/photo.jpeg --bundle-id com.example.app --container-type data
lim ios lsof
```

#### simctl and XCTest for tools that expect a local simulator

`lim ios simctl --compat` acts as a local `xcrun simctl`, so tools that drive simctl themselves can use Limrun simulators. Like a local simctl, it sees only its own devices: the instances its `create` made, labeled `simctl-owner=<owner>`. `LIM_SIMCTL_OWNER` names the owner and defaults to an ID made once for this machine. `list`, `delete all` and `booted` never reach your other instances. Instances listed with their credentials in the file `LIM_SIMCTL_DEVICES_FILE` names (`{"devices": [{"id", "apiUrl", "token", "name"}]}`) are devices too, driven with their own token for as long as the file lists them and never deleted; an Xcode sandbox gives its attached simulator this way. Each device's UDID comes from its instance ID, and `delete` removes the instance. `lim ios xctest` runs the products of `xcodebuild build-for-testing` on an instance, as `xcodebuild test-without-building` would.

```bash
lim ios simctl --compat -- list devices --json
UDID=$(lim ios simctl --compat -- create "CI iPhone" com.apple.CoreSimulator.SimDeviceType.iPhone-16-Pro com.apple.CoreSimulator.SimRuntime.iOS-26-0)
lim ios simctl --compat -- install "$UDID" ./MyApp.app
lim ios simctl --compat -- launch "$UDID" com.example.app
lim ios simctl --compat -- io "$UDID" screenshot screen.png

xcodebuild build-for-testing -scheme MyApp -destination 'generic/platform=iOS Simulator' -derivedDataPath DerivedData
lim ios xctest DerivedData/Build/Products --udid "$UDID" --only-testing MyAppTests
```

Subcommands that need a local simulator, such as `erase`, `clone`, `spawn` and `io recordVideo`, exit with status 2. The runtime of a device shows once its simulator has reported its OS version; before then it is listed under the requested major version.

#### Debugging with LLDB

Attach LLDB to a running app. LLDB runs next to the simulator, so this works from any machine, including Linux. The app must be a debug build: Xcode adds the `get-task-allow` entitlement LLDB needs to those.

```bash
# One-shot: run commands and exit
lim ios lldb --bundle-id com.example.app -- --batch -o "bt all"

# Load symbols from a separate .dSYM, then break and inspect
lim ios lldb --bundle-id com.example.app --dsym ./MyApp.app.dSYM -- --batch \
  -o "breakpoint set -f ContentView.swift -l 42" -o "continue" -o "frame variable"

# Script from standard input
printf 'bt\nframe variable\n' | lim ios lldb --bundle-id com.example.app

# Live session: type LLDB commands, `quit` or Ctrl-D to detach
lim ios lldb --bundle-id com.example.app
```

Arguments after `--` go to `lldb` unchanged. Without `--batch` the session reads standard input until it ends, so pass `--batch` when nothing will close it. The app keeps running after LLDB detaches.

An app that `lim xcode build` installed on the simulator gets its debug symbols automatically: the Xcode instance sends them to the simulator when the session starts, so file and line breakpoints and `frame variable` work with no flag. Use `--dsym` for an app built anywhere else.

A simulator runs one LLDB session at a time. Backtraces, breakpoints, stepping, `frame variable`, Objective-C expressions and Python scripting work. Swift expression evaluation (`expr`, and `po` on Swift values) is not available yet.

#### Xcode Attachment

Attach an existing Xcode target so future simulator builds are installed automatically:

```bash
# Attach the last used Xcode target to the last used iOS simulator
lim ios attach-xcode

# Select the Xcode target and simulator explicitly
lim ios attach-xcode sandbox_def456 --id ios_abc123
```

This is the iOS-oriented equivalent of `lim xcode attach-simulator ios_abc123 --id sandbox_def456`.

#### App Management (iOS only)

```bash
# Install an app (local file auto-uploads, or use URL)
lim ios install ./MyApp.ipa
lim ios install https://example.com/app.ipa
lim ios install https://example.com/app.ipa --md5 <hex-digest>
lim ios install ./MyApp.ipa --launch-mode RelaunchIfRunning

# Launch — streams the app's logs until the app exits or Ctrl+C
lim ios launch-app com.example.myapp
lim ios launch-app com.example.myapp --mode RelaunchIfRunning

# Launch and exit immediately without streaming logs
lim ios launch-app com.example.myapp --detach

# Terminate
lim ios terminate-app com.example.myapp

# List installed apps
lim ios list-apps
```

#### Log Streaming (iOS only)

```bash
# Tail recent logs
lim ios app-log com.example.myapp --tail 50

# Stream logs continuously (Ctrl+C to stop)
lim ios app-log com.example.myapp --follow

# Stream full simulator syslog
lim ios syslog
lim ios syslog --json
```

#### App Performance

The instance samples the CPU and memory of every app you install once a second
and keeps the last ten minutes, so `lim ios perf` and `lim android perf` answer
at once. Android measures each app's main process and reports no disk rates;
saved captures are iOS only.

```bash
# CPU, memory and its peak, threads, disk rates and busiest threads of each app
lim ios perf

# Average and highest CPU and the highest memory over the last 2 minutes
lim ios perf --app com.example.myapp --since 2m

# Stream one line per app per second (Ctrl+C to stop)
lim ios perf --follow

# Save the samples of a whole session, then list the saved files
lim ios create --perf --persist-ttl 24h
lim ios perf-captures

# The same on Android, by package name
lim android perf --app com.example.myapp --since 2m
lim android create --perf --persist-ttl 24h
lim android perf-captures
```

`lim android perf --battery` estimates battery use instead: how much of a
reference phone's battery the whole instance would have used, split by part
such as screen, CPU and Wi-Fi. An emulator draws no battery, so the figures
price the time each part was in use with the power figures the phone ships.
The estimate runs from the instance's start, and apps see a full battery off
its charger. Time a test spends with a charger set through `dumpsys battery`
uses no battery.

```bash
# Read what the last 2 minutes used
lim android perf --battery --since 2m

# Stream the draw and its biggest parts once a second (Ctrl+C to stop)
lim android perf --battery --follow

# List the battery files saved beside each `lim android create --perf` capture
lim android perf-captures --battery
```

A saved battery file counts from its capture's start, not from the instance's
start, so its last line holds what the whole capture used, and each app's
share.

When `lim ios perf` points at a problem, ask what the app is doing. Both commands
read a running app without restarting it:

```bash
# Call stacks of every thread over 5 seconds: which code is busy
lim ios perf-stacks --app com.example.myapp

# Footprint, leaked allocations, heap by class and memory regions
lim ios perf-memory --app com.example.myapp
```

A simulator runs on a Mac, so the reports show where time and memory go, not
how the same work performs on a device.

On Android, `lim android perf` also counts janky frames: frames drawn by Views and
Compose that missed their deadline. Flutter and games draw their own frames, which are
not counted. `lim android launch-app` reports main-thread hangs of 1 second or more while
the app runs. To find where memory went:

```bash
# Footprint, Java and native heaps, and how many activities and views the app holds
lim android perf-memory --app com.example.myapp

# The Java heap as an hprof file, for Android Studio or LeakCanary's shark-cli
lim android perf-heap --app com.example.myapp -o leak.hprof
```

An app that holds more activities than Android has open may be leaking them; the heap
dump shows what holds them. Android allows heap dumps of debuggable apps only, and the
file holds everything the app had in memory, such as tokens and user data.

#### Video Recording

On iOS, recordings include touch ripples and drag trails by default. Use
`lim ios record start --no-touch-indicators` to omit them. Indicators also
appear in live views and screenshots while recording, and turn off when
recording stops or fails. Recordings include the simulator's speaker as an
audio track; use `--no-audio` to leave it out.

```bash
lim ios record start
lim ios record start --quality 8
lim ios record start --no-audio
lim ios record stop
lim ios record stop -o recording.mp4
lim ios record stop --presigned-url https://example.com/upload
```

To record only the speaker, as a 48 kHz mono WAV file, use `lim ios speaker`.
It records whether or not anyone is listening to the stream:

```bash
lim ios speaker start
lim ios speaker stop -o speaker.wav
```

#### Built App Sync (iOS only)

```bash
# Sync a built .app bundle to the current iOS instance
lim ios sync ./Build/Products/Debug-iphonesimulator/MyApp.app

# Re-sync on changes and relaunch if the app is already running
lim ios sync ./MyApp.app --watch --launch-mode RelaunchIfRunning

# Use a custom delta-sync cache
lim ios sync ./MyApp.app --basis-cache-dir ./.limsync-cache
```

#### Forward a simulator port

Reach a server running inside the simulator through a local TCP port:

```bash
lim ios forward 8100 --id <instance-ID>
# In another terminal, while WebDriverAgent is running in the simulator:
curl http://127.0.0.1:8100/status

# Local port 8080 forwards to simulator port 3000.
lim ios forward 8080:3000 --id <instance-ID>

# Choose an available local port and print it as JSON.
lim ios forward 0:8100 --id <instance-ID> --json
```

A single port uses that port on both sides. The local listener binds to `127.0.0.1`.
The forward runs in a background process and the command returns once it listens,
printing the PID; stop it with `kill <pid>`, which closes its connections. Pass
`--no-detach` to keep it in the foreground until Ctrl+C. Start the server inside the simulator separately and
bind it to the simulator's assigned IP or `0.0.0.0`. A server bound only to
`127.0.0.1` inside the simulator is not reachable through this forward.

HTTP and WebSocket clients connect without adding a Limrun authorization header.
The forward carries TCP protocols where the client sends data first; UDP and
protocols where the server sends first are not supported. `lim ios tunnel` and
`lim ios reverse` expose services on your machine to the simulator instead.

#### Maestro (iOS only)

Run the locally installed [Maestro](https://docs.maestro.dev) CLI against a remote
Limrun simulator. The command installs and launches the Maestro XCTest runner on
the instance when needed, then wires `maestro test` to it transparently.

```bash
lim ios maestro test flow.yaml
lim ios maestro test flows/

# Extra maestro flags go after --
lim ios maestro -- test flow.yaml --include-tags smoke --test-output-dir artifacts

# Creating the instance with the runner preinstalled skips the install step
lim ios create --install-asset appstore/maestro-ios-runner-2.5.1.tar.gz
```

#### Argent (iOS only)

Drive a remote Limrun simulator with the locally installed
[Argent](https://github.com/software-mansion/argent) toolkit. The command starts
Argent's tool-server wired to the instance, and the simulator then appears in
`list-devices` next to your local devices. It stays running until Ctrl+C.

```bash
# Terminal 1: prints the device id Argent lists the simulator under
lim ios argent

# Terminal 2: your agent, or Argent's own CLI, with the same Argent install
argent run list-devices
argent run describe --udid 'ext:limrun-<id>:<udid>'

# `argent server start` flags go after --
lim ios argent -- --port 4000
```

A tool-server that is already running is replaced, because it must start with
this wiring. Tapping, typing, screenshots, the UI tree, app launch and install
work. Screen recording, the native inspection tools and the native profiler
do not: they need Argent's helper processes beside the simulator. After `paste`,
iOS can show its "Allow Paste" prompt, which the agent taps like any other alert.

Android needs no command. `lim android create` connects the emulator over ADB,
and Argent lists it like any other ADB device.

---

### Android

```bash
lim android create       # Create a new Android instance
lim android list         # List all ready Android instances
lim android get <ID>     # Get details of a specific instance
lim android delete <ID>  # Delete an instance
```

#### Create Options

```bash
# Basic (prints a Console URL you can open in the browser)
lim android create

# With apps pre-installed
lim android create --install ./my-app.apk --install ./another.apk

# With a specific Android OS version and device model
lim android create --os-version 15 --model tablet

# Create without opening an ADB tunnel
lim android create --no-connect

# Full options
lim android create --jurisdiction us --display-name "CI Test" --label env=ci --rm
```

**Android-specific flags:**

| Flag                     | Description                                            |
| ------------------------ | ------------------------------------------------------ |
| `--os-version <version>` | Android OS major version (`14` to `17`)                |
| `--model <model>`        | Android device model (`phone`, `tablet` or `foldable`) |
| `--[no-]connect`         | Start an ADB tunnel immediately (default: true)        |
| `--adb-path <path>`      | Path to `adb` binary (default: `adb`)                  |

`lim android create` always prints a Console URL such as `https://console.limrun.com/stream/android_...` that you can open in the browser for live viewing. For automation, `--no-connect` is usually the safest default.

#### Device Interaction

All interaction commands accept an optional `--id`. When omitted, the last created Android instance is used.

```bash
# Screenshots
lim android screenshot screenshot.png

# Tapping
lim android tap 100 200
lim android tap-element --resource-id com.example:id/button
lim android tap-element --content-desc "Sign In button"
lim android tap-element --text "Sign In"
lim android find-element --resource-id com.example:id/button --json

# Text input
lim android type "Hello World"
lim android type "Hello World" --resource-id com.example:id/search_input
lim android press-key enter

# Scrolling
lim android scroll down --amount 500
lim android scroll down --resource-id com.example:id/list --amount 500

# Batch actions and raw touches: a drag, then a long press
lim android perform --action type=touchDown,x=540,y=1600 --action type=wait,durationMs=100 \
  --action type=touchMove,x=540,y=600 --action type=touchUp,x=540,y=600
lim android perform --action type=touchDown,x=540,y=1200 --action type=wait,durationMs=800 \
  --action type=touchUp,x=540,y=1200
lim android perform --file ./actions.yaml

# UI inspection
lim android element-tree

# Install app
lim android install ./app.apk

# Open URL
lim android open-url https://example.com

# Wi-Fi bandwidth limits
lim android set-wifi-bandwidth --down-kbps 1000
lim android set-wifi-bandwidth --up-kbps 1000
lim android set-wifi-bandwidth --up-kbps 0

# Video recording
lim android record start
lim android record start --quality 8
lim android record stop
lim android record stop -o recording.mp4
lim android record stop --presigned-url https://example.com/upload

# Logcat (arguments after `--` are forwarded to logcat verbatim)
lim android logcat
lim android logcat -- -t 50
lim android logcat -- -T 50 *:E
```

#### ADB Tunnel

Connect to a running Android instance for direct `adb` access:

```bash
lim android connect
lim android connect --id android_abc123 --adb-path /usr/local/bin/adb
```

The tunnel runs in a background process and the command returns once it is up, printing the PID; stop it with
`kill <pid>`. Pass `--no-detach` to keep it in the foreground until Ctrl+C. While connected, you can use `adb` commands.

---

### Proxies

Save your own forward proxy, such as a residential proxy provider's endpoint, and Android, iOS and
macOS instances created with it reach the domains you choose from the proxy's address. Everything
else leaves as usual. A proxy saved with `--all-traffic` carries everything a macOS instance sends,
and all proxy-aware HTTP(S) of an iOS simulator. Without a provider of your own, `--proxy managed` uses
[the residential proxy that Limrun runs](#the-managed-proxy).

```bash
# The password lives in a secret. No proxy command takes or prints it.
lim secret create provider/password
printf %s "$PROXY_PASSWORD" | lim secret write provider/password --stdin

# Save a proxy for chosen domains.
lim proxy create residential \
  --url https://gate.example.com:7000 \
  --username 'acct-session-{instance}' \
  --password-secret provider/password \
  --domain example.com --domain '*.example.org'

# Keep the username in a secret too, when your provider's username is itself a key.
lim proxy create residential --url https://gate.example.com:7000 \
  --username-secret provider/username --domain example.com

# Save a proxy for all traffic of a macOS instance.
lim proxy create everything --url https://gate.example.com:7000 \
  --username acct --password-secret provider/password --all-traffic

# Start an instance that uses one.
lim android create --proxy residential
lim ios create --proxy residential
lim windows create --proxy residential
lim macos create --proxy everything

lim proxy list
lim proxy update residential --domain example.com --domain example.net
lim proxy update residential --password-secret provider/new-password
lim proxy delete residential
```

- The URL must be `https`. `--domain` takes exact names and `*.` wildcards; pass `--all-traffic`
  instead for everything.
- Give `--username` or `--username-secret`, not both. `--username` needs `--password-secret`.
  A provider that takes only a username needs `--username-secret` alone. Secrets are named by ID
  or exact name, and saving a proxy needs read permission on each one.
- `{instance}` in the username is optional. Limrun replaces it with a stable key for each
  instance, which a provider that supports sessions uses to keep one session on one IP. Without
  it, all instances share one session.
- `lim proxy list` shows each proxy's address, what it carries and how many running instances use
  it. The username is shown only to those who may change the proxy, and reads "kept in a secret"
  when it is.
- The proxy is fixed for an instance's whole life, and `get` shows the one it recorded. A domain
  added with `lim proxy update` applies to instances created afterwards; a domain removed stops
  working for running instances too. `--url` cannot move a proxy to another host: create a new
  proxy for that.
- An instance takes a private tunnel (`--tunnel`) or a proxy (`--proxy`), not both.
- `--reuse-if-exists` returns only an instance on the same proxy with the same domains. A create
  that names another proxy, or none, starts a new instance instead.
- If the proxy is unreachable or rejects the credentials, connections it should carry fail. They
  do not fall back to a direct connection.
- On an iOS simulator the proxy is carried by the simulator's system HTTP and HTTPS proxy, which
  points at it before the instance turns ready. Safari and apps that follow the system proxy send
  the proxy's domains through it. Traffic that ignores the system proxy, such as raw sockets, UDP
  and an app that sets its own proxy configuration, leaves as on any instance. `lim ios proxy set`
  and `lim ios proxy clear` are refused on such an instance. Not on watch simulators.
- In a Chrome instance the browser sends every request through the instance, which carries the
  proxy's domains through the proxy, so pages and service workers follow it alike. The browser
  restarts once before the instance turns ready, and a CDP client cannot give a browser context a
  proxy of its own.
- This is not the device proxy of `lim android proxy set`, which points a running device's
  system proxy at a host and port and takes no credentials.

What `--all-traffic` covers:

- On an iOS simulator it carries all proxy-aware HTTP(S): everything Safari and apps that follow
  the system proxy request.
- In a Chrome instance it carries every connection the browser opens. The browser never uses
  QUIC, and WebRTC sends no UDP that would bypass the proxy. The rest of this list is about a Mac, a Windows guest and an Android device.
- Every TCP connection the Mac opens to a public address goes through the proxy.
- UDP other than DNS is dropped, so browsers fall back from QUIC to TCP.
- DNS lookups still leave from Limrun, not through the proxy.
- The Mac has no IPv6.
- If the proxy fails, connections fail. Nothing leaves directly.

#### The managed proxy

Without a provider of your own, a Mac, an iOS simulator, an Android device, a Windows guest or a Chrome instance can use a residential
proxy that Limrun runs, so sites see a residential address instead of a datacenter one. Limrun enables it per
organization; elsewhere the create is refused with the reason.

```bash
lim macos create --proxy managed
lim ios create --proxy managed
lim android create --proxy managed
lim windows create --proxy managed
lim chrome create --proxy managed
lim ios create --proxy managed --proxy-country DE
```

- On a Mac, a Windows guest and an Android device, every TCP connection to a public IPv4 address
  goes through it. UDP other than DNS is dropped or refused, DNS lookups still leave from Limrun,
  and there is no IPv6.
- On an iOS simulator, the system HTTP and HTTPS proxy points at it before the instance turns
  ready, so Safari and apps that follow the system proxy leave through it. Traffic that ignores
  the system proxy is not carried: raw sockets, UDP and an app that sets its own proxy
  configuration leave as on any instance. Check such an app before relying on its address.
  `lim ios proxy set` and `lim ios proxy clear` are refused while it is on. Not on watch simulators.
- In a Chrome instance it carries every connection the browser opens, as `--all-traffic` does.
- If the proxy cannot carry a connection, it fails. Nothing falls back to a direct connection.
- It cannot be combined with `--tunnel`.
- `get` shows it as `Proxy: managed, run by Limrun`, and `--reuse-if-exists` returns only an
  instance that is on it too.
- `--proxy-country DE` picks the country it exits in. Without it Limrun picks the country closest
  to the hardware the instance runs on, and `get` shows which (`exits in NL`). A country that is not
  offered where the instance runs is refused, never replaced by another. It applies to
  `--proxy managed` only: a proxy of your own exits where your provider puts it.
- If you saved a proxy of your own under the name `managed`, `--proxy managed` still means that
  proxy, and the command says so. Pass `--residential-proxy` for the one Limrun runs, or rename
  yours.

---

### Xcode

Standalone Xcode build sandboxes for remote compilation.

```bash
lim xcode create          # Create a new Xcode sandbox
lim xcode create --ios    # Create an Xcode sandbox plus a fresh simulator and attach them
lim xcode list            # List all ready Xcode instances
lim xcode get <ID>        # Get details of a specific instance
lim xcode delete <ID>     # Delete an instance
lim xcode attach-simulator <IOS_ID> --id <XCODE_ID>
lim xcode attach-macos <MACOS_ID> --id <XCODE_ID>   # Install and launch Mac builds on a macOS instance
lim xcode detach-macos --id <XCODE_ID>
lim xcode version         # Xcode the sandbox builds with
lim xcode use xcode@27    # Prefer an Xcode version for this workspace (switches the sandbox now)
lim xcode version list    # Xcode versions the sandbox can build with
```

To build a Mac app, attach a macOS instance and build for `macosx`. Each build installs the app in
the macOS instance's `~/Applications` and launches it, sending only the files that changed since
the previous build. While a macOS instance is attached and no simulator is, `macosx` is the default.

```bash
lim xcode attach-macos <MACOS_ID> --id <XCODE_ID>
lim xcode build --sdk macosx
```

To see Swift edits without restarting the app, build with `--hot-reload` while a simulator is
attached, or a macOS instance for a Mac app. The first build installs and launches the app as usual.
When a later `--hot-reload` build changed only Swift code, the running app shows the edit as the
build ends and keeps its state; any other build, such as one that changes a resource or a type's
stored properties, is installed and launched. Lines starting with `Hot reload:` in the build output
say which happened.

```bash
lim xcode build ./MyProject --ios --hot-reload
lim xcode build ./MyMacApp --sdk macosx --hot-reload
```

It applies to Debug builds for the iOS simulator and for macOS. Code that already ran, such as app
startup, and closures created before a reload keep their old behavior until the app restarts. React
Native and Expo projects are built normally, because Fast Refresh already shows their JavaScript edits.

Reach private hosts, such as an internal Git server or package mirror, through a private tunnel that
`lim tunnel run` serves from your network:

```bash
lim xcode build . --tunnel corp-network
```

`lim xcode create`, `build`, `test`, `sync`, and `run` accept `--tunnel`. A sandbox on a tunnel becomes
ready once the tunnel attaches, and `build`, `test`, `sync`, and `run` reuse the last sandbox only when it
names the same tunnel. Builds and commands reach the tunnel's hosts through an HTTP proxy that
`HTTP_PROXY` and `HTTPS_PROXY` name, which git over HTTP(S), Swift packages cloned that way, CocoaPods, and
curl use. Swift package binary targets and registries download through URLSession, which ignores those
variables on macOS, so they do not reach the tunnel; neither do git over SSH, other raw TCP, or the
tunnel's `localhost` routes. The simulator that `--ios` attaches is not on the tunnel. A proxy that your
build sets itself takes precedence.

### Disk snapshots

If a snapshot cannot be restored, including a checksum mismatch or download
failure, the CLI warns and continues with a cold workspace. The instance stays
available and the build can regenerate its dependencies and outputs. A lost
snapshot-status connection also leaves the build free to continue.

New Xcode and Gradle instances created by the CLI automatically restore and save a disk snapshot using the
Git origin host/repository and project subdirectory, for example
`github.com/acme/monorepo/apps/ios`. SSH and HTTPS origins produce the same key;
branches and commits share it. The key alone controls both restore and save.
Discovery reads repository-local Git metadata directly, including worktree and
submodule pointers, so it does not require the Git executable. Global Git
settings and URL rewrites are not used; config includes require an explicit key.

`build`, `test`, and `sync` use their project path; `create` uses the current
directory. `lim run` uses its detected project, and `lim ios create --xcode`
uses the current directory. Existing instances keep their original snapshot settings. Without
a usable Git origin, pass `--snapshot-key` explicitly. Use `--no-snapshot` to
create an uncached instance.

Pass `--snapshot-ttl 7d` to expire a saved Xcode or Gradle snapshot seven days
after publication. Each save starts a new TTL. A restore does not extend it.
Omitting the flag on a new instance sets a 30-day TTL. On an existing instance
the flag updates the TTL of the save key the instance already has. An instance
without a save key stays unchanged unless `--snapshot-key` is also passed.

From the project directory:

```bash
XCODE_ID=$(lim xcode create --quiet)
lim xcode build . --id "$XCODE_ID" --scheme MyApp
lim xcode delete "$XCODE_ID" --wait-snapshot
```

The first build starts cold. Termination publishes the workspace, and the next
instance restores it. Override with `--snapshot-key` when separate branches or
Xcode versions need independent saved state. Use `--snapshot-restore-keys "myapp-pr51,myapp-main"` at
creation for ordered exact-key and literal-prefix fallbacks. Leave
`--snapshot-paths` unset to save the whole workspace. On existing instances,
restore keys and paths stay fixed; `build --snapshot-key` only binds a publication
key to a workspace already prepared for snapshots.

To encrypt the Xcode snapshot with a key only you hold, pass
`--snapshot-encryption-key` (32 random bytes in Base64, from
`openssl rand -base64 32`) to `lim xcode create`, `build`, `sync` and `run`,
and to `lim run` for an iOS project; `lim ios create --xcode` takes
`--xcode-snapshot-encryption-key`. The CLI sends the key to the sandbox after
it is created and waits for the restore. Pass it again to every build, sync and
run command, since a restarted sandbox forgets it and saves nothing without it. The Xcode flags never
read `LIM_SNAPSHOT_ENCRYPTION_KEY`. A wrong key fails the restore with
`key_mismatch`, and the sandbox then saves nothing, so the stored snapshot stays
as it was. `--reuse-if-exists` cannot be combined with the key.

The legacy `--cache-key`, `--cache-restore-keys`, `--cache-paths`, and `--wait-cache`
flags remain supported. `--basis-cache-dir` still controls the separate local
source-upload cache.

```bash
# Create with options
lim xcode create --rm --jurisdiction us --hard-timeout 1h

# Build (automatically syncs the project path first)
lim xcode build ./MyProject --scheme MyApp --workspace MyApp.xcworkspace

# Run a project command (syncs the current directory first)
lim xcode run -- make api

# Build and upload artifact
lim xcode build ./MyProject --scheme MyApp --upload my-app-build

# Build with app config values available as Xcode build settings
lim xcode build ./MyProject --scheme MyApp --build-setting 'SWIFT_ACTIVE_COMPILATION_CONDITIONS=$(inherited) LIMRUN' --build-setting APP_CONFIG_DEV_LOGIN_SECRET="$DEV_LOGIN_SECRET"

# Signed device build
lim xcode build ./MyProject --scheme MyApp --certificate-p12 ./certificate.p12 --certificate-password "$P12_PASSWORD" --provisioning-profile ./profile.mobileprovision --upload signed-device-build.ipa

# Get an HTTP callback with the result and a build-log URL when the build finishes
lim xcode build ./MyProject --webhook-url https://ci.example.com/hooks/limrun --webhook-header Authorization="Bearer $HOOK_SECRET"

# Headless one-shot build: return after submission and reap the fresh instance shortly after completion
lim xcode build ./MyProject --detach --inactivity-timeout 3s

# Snapshot the active build (or show the latest completed build)
lim xcode logs

# Replay the active build and follow it to completion
lim xcode logs --follow

# Tag the callback so your endpoint can tell builds apart; labels come back verbatim in the payload's "labels" field
lim xcode build ./MyProject --detach --webhook-url https://ci.example.com/hooks/limrun --webhook-label pipeline=release --webhook-label commit="$GIT_SHA"

# Same callback, configured through the environment instead of the command line
LIM_WEBHOOK_URL=https://ci.example.com/hooks/limrun \
  LIM_WEBHOOK_HEADERS="Authorization=Bearer $HOOK_SECRET" \
  lim xcode build ./MyProject --detach

# Attach an existing simulator so builds auto-install there
lim xcode attach-simulator ios_abc123 --id sandbox_def456

# Pick the Xcode for this workspace once; builds, tests, runs, syncs, RBE and new sandboxes follow it.
# A bare major selects that major's GA release; a major.minor pins an exact version, typically a beta.
lim xcode use xcode@27
lim xcode build ./MyProject           # builds with the Xcode 27 GA
lim xcode build ./MyProject --xcode-version 27.1   # one-off override to the 27.1 beta, not remembered
lim xcode version unset               # forget the preference; the sandbox goes back to the node default

# Tune sync cache or ignore additional paths
lim xcode sync ./MyProject --watch --basis-cache-dir ./.limsync-cache
lim xcode sync ./MyProject --ignore "\\.xcuserdata/" --ignore "^DerivedData/"
lim xcode sync ./MyProject --ignore "^\\.env($|\\.)" --ignore "\\.xcconfig$"
```

Sync precedence is: the client basis cache is always excluded; `--include`
wins over `--ignore`; `--ignore` wins over built-in `.env` and `.xcconfig`
force-includes; built-in exclusions and `.gitignore` rules then apply. Match
an ignored parent directory to prune its subtree. Without `--ignore`, Xcode
sync continues to include gitignored `.env`, `.env.*`, and `.xcconfig` files.

---

### macOS

A macOS instance is a full macOS virtual machine. Open its console URL to see and control the desktop.

```bash
lim macos create        # Create a macOS instance and wait until it is ready
lim macos list          # List ready macOS instances (--all for every state)
lim macos get [ID]      # Show an instance and its console URL
lim macos delete [ID]   # Delete an instance and discard its disk
```

`get` and `delete` default to the last macOS instance created in the current workspace.

Work inside the guest, as its user `limrun`, who can run `sudo` without a password:

```bash
lim macos run -- sw_vers                 # Run a command; output streams, its exit code is kept (alias: exec)
lim macos ssh 8080                       # Forward localhost:8080 to the guest's SSH in the background
ssh -p 8080 limrun@localhost             # ...then connect
lim macos forward 3000                   # Reach a server in the guest at localhost:3000, in the background
lim macos forward 8080:3000              # ...or on another local port
lim macos list-apps                      # List the guest's apps, with a PID for running ones
lim macos launch-app com.apple.TextEdit  # Launch an app by bundle ID, name or path
lim macos terminate-app com.apple.TextEdit
```

Install a Mac app into the guest's `~/Applications`, from a `.app` folder, a tar.gz or zip of one, or an asset.
`lim xcode build --sdk macosx --upload <asset-name>` publishes such an asset. `--launch-mode` opens the app once
installed; without it the app installs closed:

```bash
lim macos install ./build/Hello.app --launch-mode ForegroundIfRunning
lim macos install --asset-name preview/my-app/pr-12-macos
lim macos create --install-asset preview/my-app/pr-12-macos --launch-mode ForegroundIfRunning  # Install once it is ready
```

`lim macos ssh` authorizes your default public key (`~/.ssh/id_ed25519.pub`, `id_ecdsa.pub` or `id_rsa.pub`), or
creates one in `~/.lim/ssh`; pass `--public-key` to use another. Password logins stay off. The forward runs in a
background process, which the command prints with its PID; stop it with `kill <pid>`. Pass `--no-detach` to keep it in
the foreground until Ctrl-C.

`lim macos forward` reaches a server that listens on the guest's loopback, `127.0.0.1` or `::1`, or on all
interfaces. Nothing else can connect to the guest's ports.

Drive an iOS simulator booted in the guest, with `xcrun simctl`, Xcode or Simulator.app, with `lim ios` commands.
A simulator is listed as booted once it can stream and take commands:

```bash
lim macos run -- xcrun simctl boot "iPhone 17 Pro"
lim macos simulators                       # List the guest's simulators
lim macos simulators use "iPhone 17 Pro"   # Point lim ios commands at one, by name or UDID
lim ios screenshot simulator.png
```

The other way round, code in the guest reaches services on your machine through a destination tunnel:

```bash
lim macos tunnel --selector localhost:3000          # The guest's localhost:3000 is this machine's
lim macos tunnel --selector "*.corp.example" --detach  # Names resolve in the guest and are dialed from here
lim macos tunnel status
lim macos tunnel stop
lim macos create --tunnel staging                   # Or name a private tunnel that lim tunnel run serves
```

HTTP and HTTPS through the tunnel are inspected as on iOS and Android: `--har` saves them, and `--no-inspect`
relays traffic untouched. The first inspected tunnel has the guest trust the instance's inspection CA, which
shows a system dialog on the screen for a few seconds. Trust your own proxy's CA the same way:

```bash
lim macos tunnel --selector api.corp.example --har ./capture.har
lim macos ca add ./proxy-ca.pem
```

Without a tunnel, the instance can add headers to its own requests to the domains you name, next to
`Limrun-Instance-Id`. A domain is an exact name or a `*.` wildcard, which covers its subdomains but not the
name itself. The guest's network decrypts their HTTPS with a certificate authority the guest trusts, so an app
that pins certificates cannot reach them, and a tunnel's domain takes precedence. Up to 64 domains:

```bash
lim macos create --egress-domain api.example.com --egress-domain "*.example.net" --egress-header "X-Run-Id: run-4812"
lim macos create --egress-domain api.example.com --egress-header-from-secret "Authorization=name/api-key"
```

The CLI sends the domains and headers to the instance once it is ready, before it returns, and nothing about
them goes into the create request. Header values stay in the instance's memory. `--egress-header-from-secret`
names an organization secret, which the instance reads itself; the CLI grants its role read on the secret. If
the instance refuses the set, the CLI deletes it, unless `--reuse-if-exists` returned it. The instance is
labeled `egress-headers=<digest>` of the domains, header names and secrets, so `--reuse-if-exists` returns
only one with the same egress settings, and sends it the headers again. `--tunnel-header-from-secret` reads
tunnel headers from secrets the same way on iOS, Android and macOS.

Record the screen, with the guest's speaker as its audio track unless you pass `--no-audio`, or the speaker
alone as a WAV file. Read an app's log, and see the running apps' CPU and memory. An app's log has its messages in
the unified log, and its stdout and stderr when `lim macos launch-app` started it; macOS sends the output of an app
started any other way nowhere:

```bash
lim macos record start                   # lim macos record stop -o recording.mp4
lim macos speaker start                  # lim macos speaker stop -o speaker.wav
lim macos launch-app com.example.app --env API_URL=https://example.com
lim macos app-log com.example.app --follow
lim macos perf --since 2m
lim macos create --record --events --app-logs com.example.app --perf --persist-ttl 24h
lim macos recordings                     # Also app-logs, events and perf-captures
```

Drive the screen. Coordinates are pixels of `lim macos screenshot`, from the top-left corner:

```bash
lim macos screenshot screen.jpg
lim macos tap 640 360                    # Click (--right for a context menu)
lim macos type "hello" --enter
lim macos press-key q --modifier command
lim macos scroll down --amount 600 --coordinate 640,400
lim macos drag --from 200,300 --to 600,300   # Also lim macos swipe, as on iOS
```

`lim macos ax` reads the frontmost app's accessibility tree and acts on its elements by the same selector
flags as on iOS. The tree starts at any system prompt in front of the app, and its frames are pixels of
`lim macos screenshot`. A selector must match exactly one element:

```bash
lim macos ax tree --json                          # --wait-for-idle-timeout-ms 3000 waits for the screen to settle
lim macos ax focused                              # where typed text goes
lim macos ax tap --ax-label "Save"                # --activate ax presses it without moving the mouse
lim macos ax set-value "user@example.com" --ax-unique-id emailField   # instant, no key events
lim macos ax set-value "long text" --focused
lim macos ax increment --type Slider              # Also decrement
```

Each element's `actions` lists what it can do. Standard actions go through `ax action`, whose help lists all
eleven, and an app's own actions through `ax custom-action`:

```bash
lim macos ax action showMenu --type Row --ax-label-contains "Invoice"
lim macos ax action raise --type Window --title "Untitled"
lim macos ax custom-action Archive --type Row --ax-label-contains "Invoice"
lim macos ax focus --ax-unique-id emailField
lim macos ax select --type Row --ax-label "Documents"   # --deselect clears it
lim macos ax expand --type Row --ax-label "Documents"   # Also collapse
```

Edit text by range, in UTF-16 code units. Without selector flags these act on the focused element:

```bash
lim macos ax find-text "invoice" --ignore-case    # location, length and frame of each match
lim macos ax select-text 12 7
lim macos ax replace-text "receipt"
```

Arrange windows, press menu bar items without opening the menus, and wait for the screen to change:

```bash
lim macos ax window-frame 0,25,1280,775 --type Window
lim macos ax window-state fullScreen --type Window   # minimized, fullScreen or normal
lim macos ax menu                                 # the frontmost app's menu bar, with shortcuts
lim macos ax menu File --list                     # one menu
lim macos ax menu File "Export as PDF..."         # press it; --bundle-id picks another running app
lim macos ax wait-for --type Sheet --timeout 20   # --gone waits until nothing matches
```

When macOS asks for a password, such as an administrator's to install a package or the keychain's for a
saved item, drive the guest up to the prompt and let the instance answer it. It types the guest user's name
and password, `limrun`, presses Return, and fails when no prompt is on the screen or the prompt refuses the
password:

```bash
lim macos accept-auth-dialog
```

Grant an app privacy permissions instead of switching them on in System Settings, or revoke them. Name the
app by its bundle ID, its name, its `.app` bundle path, or an executable's absolute path. The permissions are
`accessibility`, `screen-recording`, `input-monitoring`, `post-events`, `full-disk-access`, `developer-tools`
and `remote-desktop`, or `all` for every one. Camera, microphone and other permissions macOS keeps per user
are not covered; answer their prompts on the screen:

```bash
lim macos grant com.example.App accessibility screen-recording
lim macos grant /usr/local/bin/agent all
lim macos revoke com.example.App screen-recording
```

Keep the guest's changes between instances with a disk snapshot, an asset of kind `MacOSSnapshot`.
`--snapshot-key` names the asset the instance saves under when it terminates, and restores from
once it is ready; `--snapshot-restore-keys` restores from other names first. `--snapshot-encryption-key`,
or `LIM_SNAPSHOT_ENCRYPTION_KEY`, encrypts the snapshot with a key only you hold. The CLI adds the asset
permissions to the instance's role. An instance restores at most once, so one that `--reuse-if-exists`
returns after it already restored keeps its disk as it is.

```bash
lim macos create --snapshot-key my-mac
lim macos delete --wait-snapshot         # Wait until the save is published; fails if it is not
lim macos snapshot list                  # List saved snapshots; snapshot get and delete take a name
```

**Flags for `macos create`:**

| Flag                                             | Description                                                                         |
| ------------------------------------------------ | ----------------------------------------------------------------------------------- |
| `--jurisdiction <value>`                         | Create only in this jurisdiction: `us` or `eu`                                      |
| `--inactivity-timeout <value>`                   | Delete after this long without input or API calls (e.g. `30m`)                      |
| `--hard-timeout <value>`                         | Delete after this long regardless of activity (e.g. `3h`)                           |
| `--display-name <value>`                         | Name shown in listings and the console                                              |
| `--label <key=value>`                            | Metadata label, repeatable                                                          |
| `--reuse-if-exists`                              | Return a running instance whose labels exactly match `--label` instead of a new one |
| `--record`                                       | Start a persisted screen recording once the instance is ready                       |
| `--app-logs <bundle-id>`                         | Start a persisted capture of this app's log                                         |
| `--events`                                       | Start a persisted capture of the clicks, scrolls and keys it receives               |
| `--perf`                                         | Save the running apps' CPU and memory, sampled once a second                        |
| `--persist-ttl <value>`                          | How long those captures are kept (default `72h`)                                    |
| `--egress-domain <domain>`                       | Domain whose requests from the instance carry the egress headers, repeatable        |
| `--egress-header <Name: value>`                  | Header sent to the ready instance for the `--egress-domain` domains, repeatable     |
| `--egress-header-from-secret <Name=name/secret>` | Header for the `--egress-domain` domains read from a secret, repeatable             |

---

### Windows

A Windows instance is a full Windows virtual machine. Open its console URL to see and control the desktop.

```bash
lim windows create        # Create a Windows instance and wait until it is ready
lim windows list          # List ready Windows instances (--all for every state)
lim windows get [ID]      # Show an instance and its console URL
lim windows delete [ID]   # Delete an instance and discard its disk
```

`get`, `delete` and the commands below default to the last Windows instance created in the current workspace.
To hand one instance to an agent without an API key, pin it with
`lim windows set-instance --api-url <status.apiUrl> --token <status.token>`, or export
`LIM_WINDOWS_INSTANCE_URL` and `LIM_WINDOWS_INSTANCE_TOKEN`.

Work inside the guest as the logged-on user, who has administrator rights. `run` takes a PowerShell command line
and streams its output as it arrives; Ctrl-C ends it. Guest paths are absolute, such as `C:\work\app`, or relative to
the user's profile folder. Name an app by its executable's path, a packaged app's AppUserModelID, or its name:

```bash
lim windows run -- Get-ComputerInfo                 # Its exit code is kept (alias: exec)
lim windows run --cwd 'C:\work\app' --env CI=1 -- dotnet build
lim windows list-apps                               # List the guest's apps, with a PID for running ones
lim windows launch-app 'C:\Windows\notepad.exe'
lim windows terminate-app 'C:\Windows\notepad.exe'
lim windows ca add ./proxy-ca.pem                   # Trust a CA certificate machine-wide
```

Move files and folders in and out, reach the guest's servers through localhost, and log in over SSH. `sync`
sends only what changed after the first sync, and `--watch` keeps sending changes; `forward` and `ssh` run in the
background and print the PID to stop:

```bash
lim windows sync ./MyApp --destination 'C:\work\MyApp' --watch
lim windows push-file ./config.json 'C:\work\MyApp\config.json'
lim windows pull 'C:\work\MyApp\bin' ./bin
lim windows ls 'C:\work'
lim windows delete-file 'C:\work\MyApp\obj'
lim windows forward 8080:3000                       # localhost:8080 reaches the guest's port 3000
lim windows ssh 2222                                # Prints the ssh command to run
```

Install an app from an `.msi` or `.exe` installer, a portable `.exe`, or a zip or tar.gz of the app's folder, as a
local file or folder, an asset name or a URL. Installers run silently where the instance knows their switches, and
apps land in the user's `%LOCALAPPDATA%\Programs` and the Start menu; `lim windows install --help` says which `.exe`
runs how. `--launch-mode` opens the app once installed:

```bash
lim windows install ./dist/MyApp --launch-mode ForegroundIfRunning
lim windows install ./MyApp.msi
lim windows install --asset-name preview/my-app/pr-12-windows
```

Drive the screen. Coordinates are pixels of `lim windows screenshot`, from the top-left corner:

```bash
lim windows screenshot screen.jpg
lim windows tap 640 360                    # Click (--right for a context menu)
lim windows type "hello" --enter
lim windows press-key r --modifier meta    # meta is the Windows key
lim windows scroll down --amount 600 --coordinate 640,400
lim windows drag --from 200,300 --to 600,300   # Also lim windows swipe
```

Record the screen while you drive it. Recordings have no sound; stop downloads the MP4, and `--presigned-url`
also has the instance upload it:

```bash
lim windows record start                 # Prints the recording ID
lim windows record stop -o run.mp4       # Stops the latest recording
lim windows record start --persist       # Uploaded when it stops or the instance ends
lim windows recordings                   # Lists persisted recordings with download URLs
```

Drive apps by element through Windows UI Automation. The commands are those of `lim macos ax`; elements and selector
flags use UI Automation's own property names, as Inspect.exe shows them: `--automation-id`, `--name`, `--name-contains`,
`--control-type`, `--class-name` and `--value`. `ax tree` reads the windows in front, elevated ones included:

```bash
lim windows ax tree --visible-only --json
lim windows ax tap --automation-id num1Button        # Click its center; --activate ax presses it without the mouse
lim windows ax set-value "hello" --control-type Document --name "Text Editor"
lim windows ax menu Format "Word Wrap"                # Open each menu and press the item
lim windows ax window-state maximized --control-type Window --name-contains Notepad
lim windows ax wait-for --control-type Window --name Font --timeout 10
```

Listing a menu bar with `ax menu` opens each menu and closes it again, as Windows builds a submenu only while it is
open. `ax find-text` and `ax replace-text` refuse password fields.

Keep the guest's changes between instances with a disk snapshot, an asset of kind `WindowsSnapshot`: installed
apps and tools, services, scheduled tasks, certificates, and the user's files and settings. `--snapshot-key` names
the asset the instance saves under when it terminates, and restores from once it is ready;
`--snapshot-restore-keys` restores from other names first. `--snapshot-exclude-paths` leaves paths out of the save,
and `--snapshot-encryption-key`, or `LIM_SNAPSHOT_ENCRYPTION_KEY`, encrypts it with a key only you hold. The CLI adds
the asset permissions to the instance's role. A snapshot restores only onto an image of the same Windows build and
lineage, and an instance restores at most once.

```bash
lim windows create --snapshot-key my-pc --snapshot-exclude-paths '~\**\node_modules'
lim windows delete --wait-snapshot         # Wait until the save is published; fails if it is not
lim windows snapshot list                  # List saved snapshots; snapshot get and delete take a name
```

**Flags for `windows create`:**

| Flag                                | Description                                                                               |
| ----------------------------------- | ----------------------------------------------------------------------------------------- |
| `--jurisdiction <value>`            | Create only in this jurisdiction: `us` or `eu`                                            |
| `--inactivity-timeout <value>`      | Delete after this long without input or API calls (e.g. `30m`)                            |
| `--hard-timeout <value>`            | Delete after this long regardless of activity (e.g. `3h`)                                 |
| `--name <value>`                    | Immutable name that works like a folder path, for example `team/preview`                  |
| `--display-name <value>`            | Name shown in listings and the console                                                    |
| `--label <key=value>`               | Metadata label, repeatable                                                                |
| `--reuse-if-exists`                 | Return a running instance with the same `--name` or `--label` labels instead of a new one |
| `--snapshot-key <value>`            | Asset name the instance saves its disk snapshot under, and restores from                  |
| `--snapshot-restore-keys <value>`   | Comma-separated snapshot names to restore from first, exact name then newest prefix match |
| `--snapshot-exclude-paths <value>`  | Comma-separated guest paths the snapshot leaves out, such as `~\**\node_modules`          |
| `--snapshot-encryption-key <value>` | Base64 AES-256 key that encrypts the snapshot (env `LIM_SNAPSHOT_ENCRYPTION_KEY`)         |

---

### Chrome

A Chrome instance is one Chrome browser on Linux. Scripts drive it over the Chrome DevTools Protocol (CDP).

```bash
lim chrome create        # Create a Chrome instance and wait until it is ready
lim chrome list          # List ready Chrome instances (--all for every state)
lim chrome get [ID]      # Show an instance and its CDP URL
lim chrome delete [ID]   # Delete an instance and discard its browser
```

`get`, `delete` and the commands below default to the last Chrome instance created in the current workspace.
To hand one browser to an agent without an API key, pin it with
`lim chrome set-instance --api-url <status.apiUrl> --token <status.token>`, or export
`LIM_CHROME_INSTANCE_URL` and `LIM_CHROME_INSTANCE_TOKEN`.

Open a page and drive the screen. Coordinates are pixels of `lim chrome screenshot`, from the top-left corner:

```bash
lim chrome open-url https://example.com   # Loads it in the browser's tab
lim chrome screenshot screen.jpg
lim chrome tap 640 360                    # Click (--right for a context menu)
lim chrome type "hello" --enter
lim chrome press-key l --modifier control
lim chrome scroll down --amount 600 --coordinate 640,400
lim chrome drag --from 200,300 --to 600,300   # Also lim chrome swipe
```

The browser reaches services on your machine, such as a dev server, through a destination tunnel. The tunnel
relays traffic untouched, and an instance created with `--proxy` takes none:

```bash
lim chrome tunnel --selector localhost:3000            # The browser's localhost:3000 is this machine's
lim chrome tunnel --selector "*.corp.example" --detach  # Requested names are dialed from here
lim chrome tunnel status
lim chrome tunnel stop
```

Send the browser's traffic through a proxy you saved with `lim proxy create`, or through the residential proxy
Limrun runs (see [Proxies](#proxies)):

```bash
lim chrome create --proxy my-proxy
lim chrome create --proxy managed
```

Record the screen while you drive it. Recordings have no sound; stop downloads the MP4, and `--presigned-url`
also has the instance upload it:

```bash
lim chrome record start                 # Prints the recording ID
lim chrome record stop -o run.mp4       # Stops the latest recording
lim chrome record start --persist       # Uploaded when it stops or the instance ends
lim chrome recordings                   # Lists persisted recordings with download URLs
```

Read the browser's console and network. Pages can notice either capture, so each runs only while its command
does. The browser reports its own traffic, so HTTPS needs no certificate:

```bash
lim chrome console-log                  # The last lines the open pages logged
lim chrome console-log --follow         # Keeps printing new lines until Ctrl-C
lim chrome har --har ./capture.har      # One line per request until Ctrl-C, then the HAR file
lim chrome har --persist                # Also keeps the HAR as a session artifact
lim chrome console-logs                 # Lists persisted console captures
```

`create` and `get` print the CDP URL, a WebSocket that takes the instance's token as a Bearer `Authorization`
header. The token is never printed as plain text; read both from the JSON output:

```bash
lim chrome create --inactivity-timeout 10m --json > chrome.json
export CDP_URL=$(jq -r .cdpUrl chrome.json)             # wss://.../cdp
export CDP_TOKEN=$(jq -r .status.token chrome.json)     # The Bearer token it takes
```

Connect any CDP client with them. With Playwright:

```ts
import { chromium } from 'playwright-core';

const browser = await chromium.connectOverCDP(process.env.CDP_URL!, {
  headers: { Authorization: `Bearer ${process.env.CDP_TOKEN}` },
});
const page = browser.contexts()[0]!.pages()[0]!;
await page.goto('https://example.com');
```

**Flags for `chrome create`:**

| Flag                           | Description                                                                               |
| ------------------------------ | ----------------------------------------------------------------------------------------- |
| `--jurisdiction <value>`       | Create only in this jurisdiction: `us` or `eu`                                            |
| `--inactivity-timeout <value>` | Delete after this long without input or API calls (e.g. `10m`)                            |
| `--hard-timeout <value>`       | Delete after this long regardless of activity (e.g. `3h`)                                 |
| `--name <value>`               | Immutable name that works like a folder path, for example `team/preview`                  |
| `--display-name <value>`       | Name shown in listings                                                                    |
| `--label <key=value>`          | Metadata label, repeatable                                                                |
| `--proxy <value>`              | Send the browser's traffic through this saved proxy, or `managed` for Limrun's            |
| `--residential-proxy`          | Use the residential proxy Limrun runs                                                     |
| `--reuse-if-exists`            | Return a running instance with the same `--name` or `--label` labels instead of a new one |

---

### Assets

Assets are files (APKs, IPAs, configs, etc.) stored in Limrun's cloud storage for use with instances.

```bash
# Upload a file
lim asset push ./my-app.apk
lim asset push ./my-app.ipa -n custom-name

# Download a file
lim asset pull asset_abc123
lim asset pull asset_abc123 -o ./downloads
lim asset list --name my-app.apk --json
lim asset pull asset_abc123

# List assets
lim asset list
lim asset list --name my-app
lim asset list --name-prefix builds/
lim asset list --download-url
lim asset list --include-app-store

# Get a specific asset
lim asset list asset_abc123

# Delete an asset
lim asset delete asset_abc123
```

---

### Sessions

Sessions keep a persistent WebSocket connection to an instance in the background, making all interaction commands near-instant (~50ms instead of ~2s per command).

#### Why Sessions?

Without a session, every command creates a new connection:

```
lim ios screenshot screenshot.png # ~2s (connect + auth + screenshot + disconnect)
lim ios tap 100 200             # ~2s (connect + auth + tap + disconnect)
lim ios ax tree            # ~2s (connect + auth + fetch + disconnect)
# Total: ~6s for 3 commands
```

With a session, the connection is created once and reused:

```
lim session start               # ~2s (one-time connection setup)
lim ios screenshot screenshot.png # ~50ms (reuses connection)
lim ios tap 100 200             # ~50ms (reuses connection)
lim ios ax tree            # ~50ms (reuses connection)
lim session stop                # instant cleanup
# Total: ~2.15s for 3 commands
```

This makes sessions essential for interactive workflows, AI agent loops, and any scenario where you run multiple commands against the same instance.

#### Session Commands

```bash
# Start a session (defaults to the last remembered iOS instance, otherwise Android, then Xcode)
lim session start

# Or specify an instance explicitly
lim session start --id ios_abc123

# Multiple sessions can run simultaneously
lim session start --id ios_abc123
lim session start --id android_def456

# Check all active sessions
lim session status
lim session status --json

# Stop a specific session
lim session stop --id ios_abc123

# Stop all sessions at once
lim session stop --all
```

If only one session is active, `lim session stop` (no ID) stops it automatically. For scripts and agents, prefer `--id` explicitly so the target instance is unambiguous.

#### How It Works

Each `lim session start` spawns an independent background daemon that:

- Holds a persistent WebSocket connection to that specific instance
- Listens on its own Unix socket under `~/.lim/sessions/<hashed-instance-id>/`
- All interaction commands automatically detect the matching session and route through it
- Multiple sessions run in parallel with no shared state

#### Example: Interactive Testing

```bash
lim ios create --model iphone
lim session start

# Fast interaction loop — each command takes ~50ms
lim ios launch-app com.example.myapp --detach
lim ios ax tree | jq '.tree'
lim ios ax tap --ax-label "Login"
lim ios type "user@example.com"
lim ios ax tap --ax-label "Submit"
lim ios screenshot after-login.png

lim session stop
lim ios delete ios_abc123
```

#### Example: Multi-Device AI Agent

```bash
# Create two instances and start sessions for both
lim ios create --model iphone
lim ios create --model ipad
lim session start --id ios_phone_123
lim session start --id ios_tablet_456

# Agent controls both devices in parallel — ~50ms per command
lim ios launch-app com.example.myapp --id ios_phone_123 --detach
lim ios launch-app com.example.myapp --id ios_tablet_456 --detach

lim ios screenshot phone.png --id ios_phone_123
lim ios screenshot tablet.png --id ios_tablet_456

lim ios tap 200 400 --id ios_phone_123
lim ios ax tree --id ios_tablet_456 --json > tablet-tree.json

# Clean up all sessions
lim session stop --all
lim ios delete ios_phone_123
lim ios delete ios_tablet_456
```

#### Example: Automated Test Matrix

```bash
# Spin up devices, start sessions, run tests, tear down
DEVICES=("iphone" "ipad")
IDS=()

for model in "${DEVICES[@]}"; do
  ID=$(lim ios create --model $model --json | jq -r '.metadata.id')
  lim session start --id $ID
  IDS+=($ID)
done

# Run tests against all devices
for ID in "${IDS[@]}"; do
  lim ios launch-app com.example.myapp --id $ID --detach
  lim ios screenshot "test_${ID}.png" --id $ID
done

# Tear down
lim session stop --all
for ID in "${IDS[@]}"; do
  lim ios delete $ID
done
```

---

### Xcode Build Pipeline

Build and test iOS apps remotely using cloud Xcode sandboxes. Instances are created separately and attached: the Xcode sandbox builds, and any simulator attached to it receives the builds automatically.

#### Option A: Build First, Attach a Simulator (Recommended)

Build on a standalone Xcode instance, then attach a simulator when you need to see the app. The attach installs the latest successful build immediately, and every later successful build reinstalls automatically. Building before creating the simulator also means the simulator doesn't sit idle (burning its inactivity timeout) during a long build.

```bash
# 1. Build — creates or reuses an Xcode instance and syncs your project code first
lim xcode build ./MyProject --scheme MyApp --workspace MyApp.xcworkspace

# 2. Attach a simulator; it installs the latest successful build immediately
lim ios create --attach

# 3. Start a session for fast device interaction
lim session start

# 4. Test the built app on the simulator (~50ms per command)
lim ios launch-app com.example.myapp --detach
lim ios ax tree | jq '.'
lim ios screenshot built-app.png

# 5. Clean up
lim session stop
lim ios delete <ios-instance-ID>
lim xcode delete <xcode-instance-ID>
```

> **Note:** `lim xcode build` already syncs the project path you pass before invoking `xcodebuild`, so you do not need to call `lim xcode sync` first. To create everything up front instead, `lim ios create --xcode` creates a simulator plus an Xcode instance and attaches them, and `lim xcode create --ios` does the same starting from the Xcode side.

#### Option B: Standalone Xcode Instance

Use this when you only need to build (no simulator needed).

```bash
# 1. Create a standalone Xcode instance
lim xcode create --rm

# 2. Optionally attach an existing simulator by ID
lim xcode attach-simulator ios_abc123 --id xcode_def456

# 3. Build (automatically syncs the project path first)
lim xcode build ./MyProject --scheme MyApp --workspace MyApp.xcworkspace

# 4. Upload build artifact
lim xcode build ./MyProject --scheme MyApp --upload my-app-build

# Signed device builds default to --sdk iphoneos when signing assets are provided
lim xcode build ./MyProject --scheme MyApp --certificate-p12 ./certificate.p12 --certificate-password "$P12_PASSWORD" --provisioning-profile ./profile.mobileprovision --upload signed-device-build.ipa

# 5. Download the artifact
lim asset pull my-app-build -o ./build-output
```

#### Build Behavior

`lim xcode build [PATH]` automatically performs a one-shot code sync for the given project path before invoking `xcodebuild`. The sync step automatically ignores build artifacts (`build/`, `DerivedData/`, `.build/`), dependency folders (`Pods/`, `Carthage/Build/`, `.swiftpm/`), and user-specific files (`xcuserdata/`, `.dSYM/`).

For headless CI-style builds, pass `--detach`. The command still creates or resolves the instance and syncs the project, but returns as soon as limbuild accepts the build rather than holding an SSE log stream open until completion. The detached summary includes the exact `lim xcode logs <exec-id> --id <instance-id>` command and a Console URL for observing the build; optionally pass `--webhook-url <url>` to receive the terminal result automatically. Pass `--inactivity-timeout <duration>` (for example `3s`) to skip any cached Xcode target and create a fresh one-shot instance with that timeout; it cannot be combined with `--id`. Active builds continually report activity, so a short timeout only starts expiring once build work stops. The inactivity controller checks approximately every 15 seconds, so actual teardown can lag the configured timeout by that interval.

`lim xcode logs` and `lim gradle logs` print a point-in-time snapshot of the active build on the remembered instance, falling back to its latest retained or persisted build when none is active. Pass the build exec ID to select a specific build, `--id <instance-id>` to override the remembered instance, or `--follow` to replay an active build and continue streaming until it finishes:

```bash
lim xcode logs build-1776140344112378000 --id sandbox_abc123
lim gradle logs --follow
```

The build-capture flags are also readable from the environment (including a local `.env` file), so a wrapper or CI system can attach a callback without editing the command line — and without putting a bearer token or a signed URL into argv, where `ps` and parse-error output can expose it. This applies to both `lim xcode build` and `lim gradle build`:

| Variable                | Flag                  | Notes                                                                                                                                    |
| ----------------------- | --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `LIM_WEBHOOK_URL`       | `--webhook-url`       | Optional build-completion callback.                                                                                                      |
| `LIM_WEBHOOK_HEADERS`   | `--webhook-header`    | Several headers separated by commas, e.g. `Authorization=Bearer x,X-Trace=abc`. A literal comma inside a value is written `\,`.          |
| `LIM_WEBHOOK_LABELS`    | `--webhook-label`     | Several labels separated by commas, e.g. `pipeline=release,commit=9f3a1c`. A literal comma inside a value is written `\,`.               |
| `LIM_SIGNED_UPLOAD_URL` | `--signed-upload-url` | An explicit `--upload` takes precedence and the variable is ignored, so a wrapper's ambient URL never collides with a chosen asset name. |

A flag passed on the command line always wins over its variable, and env-sourced values are validated and sent exactly like flag-sourced ones. For `--webhook-header` and `--webhook-label` that means replacement, not merging: one `--webhook-header` on the command line drops every header `LIM_WEBHOOK_HEADERS` would have set (and likewise for labels), so repeat the ambient ones alongside yours if you need both.

#### Run project commands

`lim xcode run [RELATIVE_CWD] -- <COMMAND...>` syncs the current directory and runs a one-shot command in the Xcode sandbox. The remote working directory defaults to the synced workspace root:

```bash
lim xcode run -- make api
lim xcode run apps/api -- make generate
lim xcode run --env API_ENV=development -- npm run generate
lim xcode run --no-sync -- node --version
```

Commands stream stdout and stderr and return the remote exit code, but do not provide an interactive terminal.

To give every later command the same variables, set them once on the instance:

```bash
lim xcode setenv NPM_TOKEN=abc123 API_ENV=development
lim xcode setenv --unset API_ENV
lim xcode setenv
```

Every later run, build and test gets them, as if it passed them with `--env`; a command's own `--env` entry for the same name wins. The instance keeps the values in memory until it ends and only ever answers with their names, which `lim xcode setenv` with no arguments lists. `--clear` removes them all. `lim gradle setenv`, `lim macos setenv` and `lim windows setenv` work the same way; on macOS and Windows they apply to `run`.

Select developer tools for shell commands and managed builds with mise preferences:

```bash
lim xcode run -- mise ls-remote pnpm
lim xcode use node@24 pnpm@10.13.1 ruby@3.3
lim xcode tools install
lim xcode tools
lim xcode run -- mise use --pin node@24.5.0
```

`lim xcode tools` inspects an existing sandbox without syncing or creating an instance. Use `lim xcode tools --sync` to upload local changes first, and `--cwd apps/mobile` to inspect a nested project. Both forms require an existing sandbox; use `--id` to choose one.

`lim xcode tools install` syncs the project and runs `mise install` in that sandbox. Use `--no-sync` to install its current selections without syncing, `--cwd apps/mobile` for a nested project, and `--id` to choose an existing sandbox. The command never creates or replaces an instance.

`lim xcode use xcode@27` is equivalent to `lim xcode version set 27`: it remembers the workspace Xcode version and switches the existing sandbox. With no sandbox, it saves the preference for the next one. You can combine requests, for example `lim xcode use xcode@27 node@24`; only the other tools go into mise. Xcode takes a major (`27`, the GA of that major) or a major.minor (`27.1`, an exact version). `--cwd` applies only to mise tools; `--workspace` chooses the Limrun workspace preference.

You can browse available tool versions with `lim xcode run -- mise ls-remote <tool>`
and select one with `lim xcode use <tool>@<version>`. A synced `mise.limrun.toml`
persists `[tools]` selections for future sandboxes. The default pnpm is 10.13.1, which
predates the missing-tarball-integrity requirement; project and sandbox selections
can choose a different release.

`lim xcode use` selects tools in an existing sandbox after project sync. Mise installs a requested version if needed; use `lim xcode tools install` to install tools declared by synced project files. Use `--cwd apps/mobile` for a nested project. Sandbox selections take precedence over synced project tool requests and apply to later runs and builds.

Each run or build resolves `mise env --json` once. Synced project tool declarations override package-manager detection and image defaults. The first operation with project tool declarations installs them once; later changes require `lim xcode tools install`. Project pnpm requests retain their exact version. Other numeric requests retain the major, except Ruby, Python, Go, Flutter, Dart and pre-1.0 tools retain `major.minor`. Limrun imports the `[tools]` declarations from project mise files. Use an explicit sandbox `mise use --pin` command to select an exact release.

Both Node 22 and 24 are preinstalled, with Node 22 as the default. Image tools stay outside disk snapshots. User-installed versions under `.limbuild-sandbox/home/.mise/` can be saved when the configured snapshot paths cover them, after a successful managed build. If a restored user gem references its old sandbox path, reinstall it explicitly, for example `lim xcode run -- mise install --force bundler`. Homebrew and Apple tools have separate management; select Xcode with `lim xcode use xcode@27` and inspect it with `lim xcode version`.

For [XcodeGen](https://github.com/yonaskolb/XcodeGen) projects whose generated `.xcodeproj` is gitignored, the server generates it from your synced `project.yml` automatically before the build — it looks next to a pinned `--project`/`--workspace` path, at the synced folder root, and one directory level down. If your spec has a different name or location, pin it with `--xcodegen-spec <path>`, optionally control the output directory with `--xcodegen-project <dir>`, and anchor relative paths in the spec with `--xcodegen-project-root <dir>`; all paths are relative to the synced folder root and mirror `xcodegen generate --spec/--project/--project-root`. Passing any of these flags always regenerates the project on the server:

```bash
lim xcode build ./MyProject --xcodegen-spec specs/app.yml --xcodegen-project ios
```

Pass `--build-setting KEY=VALUE` to set Xcode build settings on the build. Any environment-style key is accepted and replaces the Limrun default with the same key. Keys are passed to xcodebuild verbatim; use `$(inherited)` to append rather than replace, e.g. `--build-setting 'SWIFT_ACTIVE_COMPILATION_CONDITIONS=$(inherited) LIMRUN'` (single-quote it so your shell does not evaluate `$(inherited)`) enables `#if LIMRUN`. An `APP_CONFIG_DEV_LOGIN_SECRET` value is referenced in `Info.plist` as `<string>$(APP_CONFIG_DEV_LOGIN_SECRET)</string>` and read at runtime with `Bundle.main`; its value is redacted in build logs.

Provide `--certificate-p12`, `--certificate-password`, and `--provisioning-profile` together to sign a real-device build. When signing assets are provided without `--sdk`, the CLI builds with `iphoneos`; pass `--sdk watchos`, `--sdk appletvos`, or `--sdk xros` for signed watchOS, tvOS, or visionOS device builds. tvOS and visionOS require an explicit SDK and scheme; their simulator SDKs are not supported yet.

Cloud signing supports the same device SDKs. `--upload-to-appstore` supports `iphoneos`, `appletvos`, and `xros`:

```bash
lim xcode build ./MyProject --scheme TVApp --sdk appletvos --configuration Release --signing-method app-store-connect --team-id "$TEAM_ID" --asc-key-id "$ASC_KEY_ID" --asc-issuer-id "$ASC_ISSUER_ID" --asc-key ./AuthKey.p8 --upload-to-appstore
lim xcode build ./MyProject --scheme VisionApp --sdk xros --configuration Release --signing-method app-store-connect --team-id "$TEAM_ID" --asc-key-id "$ASC_KEY_ID" --asc-issuer-id "$ASC_ISSUER_ID" --asc-key ./AuthKey.p8 --upload-to-appstore
```

You can override automatic App Store app selection with `--asc-app-id <app-id>` when using `--upload-to-appstore`.

---

### Bazel

`lim bazel setup` points a Bazel workspace at Limrun's build plane. Apple actions run on Limrun's Macs, Android actions on its Linux workers, and every build in your organization shares one cache. Run it in the workspace root, next to `MODULE.bazel`:

```bash
lim bazel setup
bazel build --config=limrun //app:target
```

Setup writes a gitignored `.limrun/` directory and adds `try-import %workspace%/.limrun/bazelrc` to `.bazelrc`. Rerun it after upgrading the CLI or when the workspace starts using Apple or Android rules.

For an Android workspace, setup also adds the modules Linux workers need to the root `MODULE.bazel`. It shows the lines and asks first; `--yes` adds them without asking.

Bazel gets its credentials from `lim-bazel-credentials`, which ships with the npm package and uses your `lim login` or `LIM_API_KEY`. Nothing secret is written to the workspace. Setup needs Bazel 8 or later.

| Flag          | Description                                                   |
| ------------- | ------------------------------------------------------------- |
| `--region`    | Use the build plane in this region instead of the closest one |
| `--yes`, `-y` | Add the Android lines to `MODULE.bazel` without asking        |

### Skills

By default, fetch the latest Limrun skills from `limrun-inc/skills@main` and install them into the native skills directory of AI coding agents (Claude Code, Cursor, Codex). After installation, the agent auto-discovers the skill and triggers it when you ask things like "build the iOS app" or "show me a screenshot."

```bash
# Install all skills for all agents (Expo/Bazel skills only when the folder scan finds matching clues)
lim skills install

# Pin a skills release or an exact commit
lim skills install --ref 0.1.17
lim skills install --ref <full-commit-sha>

# Narrow the install with flags
lim skills install --agents claude --agents cursor
lim skills install --agents codex --scope global
lim skills install --agents cursor --skills limrun-expo-development

# Keep existing skill directories that differ instead of updating them
lim skills install --keep-existing

# Machine-readable output for scripts
lim skills install --json
```

**Flags:**

| Flag                        | Description                                                                                                                                                          |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--ref <version-or-sha>`    | Install a skills release version, such as `0.1.17` or `v0.1.17`, or a full 40-character commit SHA. Branch names are not accepted.                                   |
| `--agents <id>`             | Target agent. Repeat to select multiple. One of: `claude`, `cursor`, `codex`. Defaults to agents with an existing skills directory, or all agents when none exists.  |
| `--skills <name>`           | Limrun skill to install. Repeat to select multiple. Defaults to all skills; in project scope, Bazel/Detox skills are included only when the folder scan finds clues. |
| `--scope <project\|global>` | `project` (default) writes into the current directory; `global` writes into the user's home directory.                                                               |
| `--keep-existing`           | Keep existing skill directories that differ from the fetched version instead of updating them.                                                                       |
| `--json`                    | Emit structured JSON instead of the human summary.                                                                                                                   |
| `--quiet`                   | Suppress non-result output.                                                                                                                                          |

The human summary and JSON `source.commit` field report the resolved commit. Save it and pass it to `--ref` to install the same source again, even if a release tag moves. Missing versions or commits fail without falling back to `main`. Skill and agent selection still follow the flags and project scan; use explicit `--skills` and `--agents` selections to keep those fixed too. `--keep-existing` can preserve local content that differs from the pinned source.

**Available skills:**

- `limrun-xcode`: Build and launch iOS apps with remote Xcode.
- `limrun-ios-simulator`: Control and test apps on Limrun iOS simulators.
- `limrun-expo-development`: Iterate on Expo / React Native apps with remote iOS dev-client workflows.
- `limrun-detox-testing` (conditional): Configure, run, and debug Detox against Limrun iOS simulators.
- `limrun-xcode-bazel` (conditional): Build Bazel-based iOS apps with remote Xcode.

**Install paths:**

| Agent       | Project                   | Global                                                                     |
| ----------- | ------------------------- | -------------------------------------------------------------------------- |
| Claude Code | `.claude/skills/<skill>/` | `$CLAUDE_CONFIG_DIR/skills/<skill>/` (default `~/.claude/skills/<skill>/`) |
| Cursor      | `.agents/skills/<skill>/` | `~/.agents/skills/<skill>/`                                                |
| Codex       | `.agents/skills/<skill>/` | `~/.agents/skills/<skill>/`                                                |

**Behavior:**

- Without flags, the command installs every skill for every agent. In project scope, two skills are conditional: `limrun-xcode-bazel` is only included when the folder scan finds Bazel workspace markers (`WORKSPACE`, `MODULE.bazel`, `.bazelrc`, ...), and `limrun-detox-testing` when it finds a `detox` dependency, a `detox` section in `package.json`, or a Detox config file (`.detoxrc*`, `detox.config.*`). Global installs are not tied to a project folder, so they skip the scan and install every skill. Pass `--skills` to override.
- If an existing skills structure is found for the chosen scope (e.g. `.claude/skills/` or `.agents/skills/` already exists), the install adopts it: skills are only installed for the agents that already have a skills directory, instead of creating directories for every agent. Pass `--agents` to override.
- The command fetches `limrun-inc/skills@main` at runtime, so skill updates do not require a new `lim` release.
- The command compares fetched vs existing skill directories byte-for-byte. Identical content is reported as `Unchanged` (no writes).
- Different content is updated in place by default and reported as `Updated`. The previous content stays reviewable in your VCS diff, so you can inspect the change or ask your agent to reconcile local edits. Pass `--keep-existing` to leave differing skill directories untouched (reported as `Skipped`).

Cursor and Codex share one copy in `.agents/skills/`: Codex reads only that folder, and Cursor reads it alongside `.cursor/skills/`, so a second copy there would show every skill twice. The same copy reaches OpenCode and any other tool that follows the AGENTS.md convention.

---

## Configuration

The CLI reads configuration from multiple sources (in order of precedence):

1. Command-line flags (`--api-key`)
2. Environment variables (`LIM_API_KEY`, `LIM_API_ENDPOINT`, `LIM_CONSOLE_ENDPOINT`), including values loaded from a local `.env` file
3. Config file (`~/.lim/config.yaml`)

**Config file keys:**

| Key                | Default                      | Description             |
| ------------------ | ---------------------------- | ----------------------- |
| `api-key`          | —                            | Your Limrun API key     |
| `api-endpoint`     | `https://api.limrun.com`     | API base URL            |
| `console-endpoint` | `https://console.limrun.com` | Console URL (for login) |

## Telemetry

The CLI sends privacy-safe product events for authentication, skill installation,
the `lim run` lifecycle, instance creation intent, and build intent. It never
sends command arguments, file or repository paths, hostnames, email addresses,
API keys, tokens, or raw error messages.

Before login, events use a random installation ID stored in
`~/.lim/telemetry.json`. Login links that ID to the authenticated account so the
journey remains continuous. Set `LIM_DISABLE_TELEMETRY=1` to disable collection.

---

## JSON Output

Commands that advertise `--json` provide a machine-readable CLI contract. Finite commands return one JSON value; streams and watch modes use newline-delimited JSON. Human-readable diagnostics go to stderr. Always check the exit status. See [the JSON output contract](./JSON_OUTPUT.md) for response shapes, stream framing, and errors:

```bash
# Get instance details as JSON
lim ios get ios_abc123 --json

# Parse with jq
lim android list --json | jq '.[].metadata.id'

# Use in scripts
INSTANCE_ID=$(lim ios create --json | jq -r '.metadata.id')
lim ios screenshot test.png --id $INSTANCE_ID
lim ios delete $INSTANCE_ID
```

---

## Workflows

### CI Testing: Install and Verify an App

```bash
# Create instance and start session for fast commands
lim ios create --install ./build/MyApp.ipa
lim session start

# Verify — each command takes ~50ms with session
lim ios launch-app com.example.myapp --detach
sleep 2
lim ios ax tree | grep "Welcome"
lim ios screenshot test-result.png

# Clean up
lim session stop
lim ios delete ios_abc123
```

### AI Agent Automation

```bash
# Create instance
INSTANCE=$(lim ios create --model iphone --json)
ID=$(echo $INSTANCE | jq -r '.metadata.id')

# Start session — all commands now run in ~50ms
lim session start

# Agent can interact at high speed
lim ios tap 200 400
lim ios type "test@example.com"
lim ios ax tap --ax-label "Sign In"
lim ios screenshot result.png
lim ios ax tree --json > ui-state.json

# Tail logs (non-streaming works through session too)
lim ios app-log com.example.myapp --tail 20

# Clean up
lim session stop
lim ios delete $ID
```

### Remote Build + Test on iOS Simulator

```bash
# Build first (creates or reuses an Xcode instance, syncs the project path automatically)
lim xcode build ./MyiOSProject --scheme MyApp --workspace MyApp.xcworkspace

# Attach a simulator; it installs the latest successful build immediately
ID=$(lim ios create --attach --json | jq -r '.metadata.id')

# Verify the built app on the simulator
lim session start
lim ios launch-app com.example.myapp --detach
sleep 2
lim ios ax tree | grep "Welcome"
lim ios screenshot test-result.png
lim session stop

lim ios delete $ID
```

### Build-Only with Artifact Upload

```bash
lim xcode create --rm --reuse-if-exists --label project=myapp

lim xcode build ./MyiOSProject --scheme MyApp --workspace MyApp.xcworkspace --upload myapp-latest
lim asset list --name myapp-latest --json
lim asset pull asset_abc123 -o ./build-output
```

---

## Development

### Setup

```bash
cd packages/cli
npm ci
npm run build
```

This package is managed with npm (CI runs `npm ci` against `packages/cli/package-lock.json`),
even though the root SDK and `packages/ui` use yarn. Use npm here, not yarn, so you do not create a
stray `yarn.lock`. The CLI's `build` still shells out to yarn to build the root SDK first, so keep
yarn installed.

### Run commands during development

```bash
# After making changes, rebuild and run
npm run build && node bin/run.js <command>

# Or use watch mode in one terminal, run in another
npx tsc --watch            # Terminal 1
node bin/run.js ios list   # Terminal 2
```

### Link globally

```bash
npm link

# Now `lim` works anywhere on your machine
lim --help
lim android list

# Unlink when done
npm unlink -g lim
```

### End-to-end testing with local SDK changes (`limx`)

Most CLI changes also touch the SDK (`@limrun/api`). `npm link` only links the CLI, so it
keeps running the published SDK from the registry. The `limx-from` helper builds both the SDK
and the CLI from a checkout, links the locally built SDK into the CLI, and installs a separate
`limx` binary that runs that build, so it never clashes with a real `lim` on your PATH.

```bash
# From the repo root (first run also installs the global `limx-from`)
./hack/limx-from

# limx now runs the local SDK + CLI build
limx ios list
limx --where          # prints which checkout limx points at

# Point limx at another worktree (builds + relinks it)
limx-from /path/to/other-worktree

# Stop using limx
limx-from --unlink
```

Iterating after the initial link:

- SDK change: `yarn build` (the link tracks `dist/`, no relink needed)
- CLI change: `yarn --cwd packages/cli build`

Note: any `yarn install` inside `packages/cli` restores the published copy of `@limrun/api`.
Re-run `limx-from` to re-link the local build. `limx --where` always tells you the current
state. (`limx --version` and `--help` still self-identify as `lim`; that's expected.)

## Select tools and run commands

Use `lim gradle sync [path]` to upload source without building; the path defaults
to the current directory. Add `--watch` to keep syncing changes until Ctrl+C.

The sandbox includes these mise-managed tools:

| Tool                       | Included compatibility lines | Default    |
| -------------------------- | ---------------------------- | ---------- |
| Node.js (with npm and npx) | 22, 24                       | 22         |
| pnpm                       | 9, 10, 11, 12                | 10.13.1    |
| Yarn                       | 1, 4                         | 1          |
| Bun                        | 1 (stable)                   | 1          |
| Java                       | Temurin 17                   | Temurin 17 |
| bundletool                 | 1                            | 1          |

Builds use your project's Gradle wrapper. Android SDK, NDK, and CMake packages
remain managed by `sdkmanager`.

Select tool versions and install missing versions explicitly:

```bash
lim gradle run -- mise ls-remote pnpm
lim gradle use node@24 java@temurin-17 pnpm@10.13.1
lim gradle tools install
lim gradle tools
```

`lim gradle tools` inspects an existing sandbox without syncing or creating an instance. Use `lim gradle tools --sync` to upload local changes first, and `--cwd apps/mobile` to inspect a nested project. Both forms require an existing sandbox; use `--id` to choose one.

`lim gradle tools install` syncs the project and runs `mise install` in that sandbox. Use `--no-sync` to install its current selections without syncing, `--cwd apps/mobile` for a nested project, and `--id` to choose an existing sandbox. The command never creates or replaces an instance.

You can browse available tool versions with `lim gradle run -- mise ls-remote <tool>`
and select one with `lim gradle use <tool>@<version>`. A synced `mise.limrun.toml`
persists `[tools]` selections for future sandboxes. The default pnpm is 10.13.1, which
predates the missing-tarball-integrity requirement; project and sandbox selections
can choose a different release.

`lim gradle use` selects tools in an existing sandbox after project sync. Mise installs a requested version if needed. Use `--cwd apps/mobile` for a nested project, and the same directory with `lim gradle tools install --cwd apps/mobile` when installing its synced project tools.

Limrun imports `[tools]` declarations from synced project mise files. These
declarations override package-manager detection and image defaults. pnpm requests retain their exact version. Most other numeric project requests retain the major version;
Ruby, Python, Go, Flutter, Dart, and pre-1.0 tools retain `major.minor`.
Limrun can update patch and minor releases within those lines independently.
`latest` opts out of a fixed line.

Each build or run resolves its mise environment once. The first sandbox operation
that reads a project mise file runs `mise install` before exporting that environment.
This happens once per sandbox. Without a project mise file, commands use image defaults.
Later changes require `lim gradle tools install`. A failed or cancelled first install
stops that operation and also requires an explicit retry. To select an exact release, run
`lim gradle run -- mise use --pin node@24.5.0`. Subsequent operations respect
that override. `lim gradle use node@24` replaces it with a Node 24 selection in the sandbox.

Run a command with the selected tools, or supply environment variables to a build:

```bash
lim gradle run -- node --version
lim gradle run --env APP_ENV=staging -- npm run generate
lim gradle build . --env APP_ENV=staging
```

`lim gradle build`, `sync`, and `run` accept `--additional-file localPath=remotePath`
to add files outside the source tree. Repeat the flag for multiple files. Remote
paths starting with `~/` target the sandbox home used by builds and tool commands;
other paths are relative to the workspace.

Reach private hosts, such as an internal Maven repository or Gradle build cache, through a private tunnel
that `lim tunnel run` serves from your network:

```bash
lim gradle build . --tunnel corp-network
```

`lim gradle create`, `build`, `sync`, and `run` accept `--tunnel`. A sandbox on a tunnel becomes ready once
the tunnel attaches, and `build`, `sync`, and `run` reuse the last sandbox only when it names the same tunnel. Builds and commands reach the tunnel's hosts through an HTTP proxy: Gradle and its
wrapper through JVM proxy properties, and tools such as curl, npm, and git through `HTTPS_PROXY`. A proxy
that your build sets itself takes precedence.

Create a secret with an initial value from stdin or a file. Keep credentials out of shell history and process arguments.

```bash
printf %s "$NPM_TOKEN" | lim secret create packages/npm --stdin --metadata '{"registry":"npm"}'
lim secret create packages/npmrc --file .npmrc
lim secret get packages/npm
```

`create NAME [VALUE]` accepts one optional source, either a value argument,
`--file PATH` or `--stdin`. With no source, it creates only the metadata.
An existing name returns a conflict and leaves the value unchanged.
Providing an initial value requires both create and write permissions. If
the write fails after creation, use the returned ID with `lim secret write <id> --stdin`.
`get` returns metadata; `list` (or `get` without a name) lists visible secrets using
`--limit` and `--offset`. Filter a listing with `--name`, `--type` and repeatable
`--metadata KEY=VALUE` (or `--metadata KEY` to require the key). Names, types and
values accept `*` and `?`, and a metadata list matches when any element does:

```bash
lim secret list --type appleProvisioningProfile --metadata bundleIDs=com.example.app
lim secret list --name 'packages/*' --metadata registry=npm
```

`update` replaces the metadata object without reading or writing the
value. Names and types cannot be changed. Metadata is stored by Limrun and must not
contain credentials.

`write NAME VALUE` saves the value argument by default. Use exactly one source:
VALUE, `--file PATH`, or `--stdin`. File and stdin input preserve all bytes, including
trailing newlines. `read` writes exact bytes to stdout; `--output PATH` creates a
file with mode `0600` and refuses to overwrite an existing file. Values must contain
1 byte to 64 KiB. Reads and writes request a short-lived grant, then transfer values
directly between this computer and Google Secret Manager.

Inside a Limrun macOS instance, `read` needs no login: it reads with the instance's
role, so it returns only secrets that role allows. Pass `--api-key` or set
`LIM_API_KEY` to read as yourself instead. Grant the role a secret when you create the
instance:

```bash
lim macos create --permission secret:name/packages/npm:read
# then, inside the instance:
lim secret read packages/npm
```

There, a GitHub secret's value is a GitHub installation token for the repositories
the installation was granted, valid for an hour.

Commands accept a secret TID, a name such as `packages/npm`, or `name/packages/npm`.
`create` always takes the literal name. Creation, metadata updates, deletion, reads,
and writes use their corresponding secret permissions. Read-only and write-only
credentials do not need permission to fetch metadata before accessing a value.

For private dependencies, bind secrets that the workload can read:

```bash
lim gradle build --file-from-secret '~/.npmrc=packages/npmrc'
lim gradle run --file-from-secret '~/.netrc=github/netrc' -- \
  git -c credential.helper= clone https://github.com/OWNER/REPOSITORY.git vendor/private-library
lim gradle set file-from-secret '~/.npmrc=packages/npmrc'
lim gradle set file-from-secret --unset '~/.npmrc'
lim gradle build --env-from-secret NPM_TOKEN=packages/npm
```

The same flags and `set` commands work with `lim xcode`. Store complete `.npmrc`, `.netrc`, or other credential files as generic secrets. Quote the entire file binding so `~/` resolves to the sandbox user's home. Other secret file paths resolve relative to the command's working directory: `/etc/var` and `etc/var` both target `<working-directory>/etc/var`. For `run apps/mobile`, that is the `apps/mobile` directory, not the workspace root. The workload fetches the bytes with its own identity; the CLI delegates exact secret read permissions when authorized and sends references only.

Command files are removed after remote execution finishes, fails, or is cancelled. Detached commands keep files until remote execution ends. Saved files refresh on the next command and remain for future commands. `set file-from-secret --clear` clears all saved bindings; removing bindings removes files on the next command. Existing ordinary files are not overwritten. A temporary override of a saved file restores it afterward. Values can contain up to 64 KiB, and files use mode `0600`. Keep them out of logs and artifacts. If using an environment binding instead, configure `.npmrc` to read `${NPM_TOKEN}`.

To copy a credential file that already exists locally instead:

```bash
lim gradle build . \
  --additional-file "$HOME/.npmrc=~/.npmrc" \
  --additional-file "$HOME/.netrc=~/.netrc"
```

Pass the flag on each sync that needs the file; omitting it removes the previously
synced file. Home files are shared by projects on the instance. If the configuration references
an environment variable, pass it with `--env` as well.

`run` syncs the current directory first. Add `--no-sync` to use the existing
remote workspace. Its optional positional directory is relative to that
workspace; `--timeout` accepts 1 through 21600 seconds and defaults to 3600.
Commands stream output and share the build slot: a new command or build cancels
the active operation. Sandbox paths such as `HOME`, `PATH`, and Android SDK
locations remain managed. The selected Node is also exposed as `NODE_BINARY`;
mise sets `JAVA_HOME`.

Image tools and user installs use separate directories. User installs persist
for the instance's lifetime. Gradle does not transfer them, or its workspace,
to a new instance. The image still includes warmed Gradle caches and a pnpm 10
store; another pnpm major may need an initial registry download.

### Native iPhone Duo folding

```bash
lim ios create --model iphone-duo
lim ios fold --json --id <instance-ID>
lim ios fold 90 --orientation landscape-left --id <instance-ID>
lim ios fold 90 --id <instance-ID>
lim ios fold 180 --id <instance-ID>
lim ios screenshot ./inner.png --display inner --id <instance-ID>
lim ios tap 300 200 --display inner --id <instance-ID>
```

Angles range from 0 (closed) to 180 (flat), including fractional degrees.
Omit the angle to read fold state. `--orientation` accepts `portrait`, `pud`
(portrait upside down), `landscape-left`, or `landscape-right`, independently of
the hinge angle. Hardware buttons remain available through `ios perform` with
`buttonDown`/`buttonUp` and `side`, `volumeUp`, or `volumeDown`.
`--display outer` captures the cover; `--display inner` captures the unfolding
display. Screenshots report upright point dimensions. Ordinary screenshot and
recording commands do not automatically follow the Duo inner display.
