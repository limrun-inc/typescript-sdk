![Limrun CLI](https://raw.githubusercontent.com/limrun-inc/lim/main/.github/cover-cli.png)

# lim

`lim` is the command line for [Limrun](https://limrun.com). It builds your app on a cloud Mac or Linux machine, runs it on a cloud iOS simulator or Android emulator, and lets you or your coding agent use the device from the terminal. It works on macOS, Linux and Windows, so you don't need a Mac, Xcode or the Android SDK.

[Quickstart](https://docs.limrun.com/quickstart) · [Command reference](https://docs.limrun.com/reference/cli) · [Console](https://console.limrun.com)

## Install

```bash
npm install -g lim
```

You need Node.js 20.9 or later. Run the same command to update. To install without Node.js, see [Standalone binary](#standalone-binary).

## Run your app

In your project folder:

```bash
lim run
```

The first time, it opens your browser so you can sign in. `lim run` then finds your iOS, Android or macOS project, builds it, opens it on a cloud device and prints a link where you can watch and control it. It also adds the Limrun [agent skills](#use-it-with-a-coding-agent) to your project. In a folder without a project, it offers to download a sample app into a new folder instead. To choose the platform yourself, use `lim run ios`, `lim run android` or `lim run macos`.

## Build and test step by step

You can also run each step yourself. Sign in once with `lim login`, then go to your project folder. For iOS, build first, then start a simulator attached to the build machine:

```bash
lim xcode build .
lim ios create --attach
```

The simulator opens your app. Each later `lim xcode build .` updates it.

Now use the app, with labels from your own screens:

```bash
lim ios ax tree                          # read what is on screen
lim ios ax tap --ax-label "Sign in"
lim ios type "ada@example.com" --enter
lim ios screenshot screen.png
```

Android works the same way:

```bash
lim gradle build .
lim android create
lim gradle attach-emulator

lim android element-tree
lim android tap-element --text "Sign in"
lim android screenshot screen.png
```

`lim android create` also connects the emulator to `adb` on your computer, if you have it.

Delete what you created when you're done. Without an ID, `delete` removes the last instance of that type:

```bash
lim ios delete
lim xcode delete
lim android delete
lim gradle delete
```

By default, instances you forget are deleted after a period without activity.

## Use it with a coding agent

Install the Limrun skills in your project, then ask your agent to build and run the app:

```bash
lim skills install
```

This works with Claude Code, Cursor and Codex. See [Set up a coding agent](https://docs.limrun.com/agents/setup).

## Commands

| Command       | What it does                                         | Guide                                                         |
| ------------- | ---------------------------------------------------- | ------------------------------------------------------------- |
| `lim ios`     | iPhone, iPad and Apple Watch simulators              | [Simulators](https://docs.limrun.com/ios/run-simulator)       |
| `lim android` | Android phone, tablet and foldable emulators         | [Emulators](https://docs.limrun.com/android/run-emulator)     |
| `lim xcode`   | Build, test and sign Apple apps                      | [Xcode](https://docs.limrun.com/ios/build-with-xcode)         |
| `lim gradle`  | Build and sign Android apps                          | [Gradle](https://docs.limrun.com/android/build-with-gradle)   |
| `lim bazel`   | Run Bazel builds on Limrun's machines                | [Bazel](https://docs.limrun.com/bazel/build-on-limrun)        |
| `lim macos`   | macOS virtual machines                               | [macOS](https://docs.limrun.com/macos/run-vm)                 |
| `lim windows` | Windows virtual machines                             | [Windows](https://docs.limrun.com/windows/run-vm)             |
| `lim chrome`  | Chrome browsers for Playwright and other CDP clients | [Chrome](https://docs.limrun.com/chrome/run-browser)          |
| `lim asset`   | Upload and download app files and build results      | [Assets](https://docs.limrun.com/platform/asset-storage)      |
| `lim tunnel`  | Let cloud devices reach your private network         | [Tunnels](https://docs.limrun.com/networking/private-tunnels) |
| `lim proxy`   | Send device traffic through a proxy                  | [Proxies](https://docs.limrun.com/networking/proxies)         |

Add `--help` to any command to see its options. The [command reference](https://docs.limrun.com/reference/cli) lists every command.

To publish to TestFlight, the App Store or Google Play, see [Connect your store accounts](https://docs.limrun.com/guides/store-authentication).

## Use it in CI and scripts

`lim login` saves a [device session](https://docs.limrun.com/security/sessions). Review the approval phrase in the browser. The CLI renews the session automatically until 14 days pass without a refresh. Run `lim logout` to sign out, or revoke a lost device from **Settings → Devices & sessions**.

For CI/CD, use [workload identity federation](https://docs.limrun.com/access/workload-identity-federation) so jobs get short-lived access without a stored API key. As an organization admin, run `lim login` locally, leave **Manage workload identity** checked, then run `lim workload-identity setup --help`. Verify the job's access with `lim whoami --json`. If your runner can't issue an OIDC token, store a scoped [API key](https://console.limrun.com/api-keys) as a secret and set `LIM_API_KEY` in the job.

Commands use the last instance you created in the current Git repository. In scripts, pass `--id` so each command uses the instance you mean, and `--json` to get output you can parse:

```bash
ID=$(lim ios create --json | jq -r '.metadata.id')
lim ios screenshot screen.png --id "$ID"
lim ios delete "$ID"
```

See the [JSON output format][json] and the [GitHub Actions guide](https://docs.limrun.com/ci/github-actions).

[json]: https://github.com/limrun-inc/lim/blob/main/packages/cli/JSON_OUTPUT.md

## Standalone binary

Each CLI [release](https://github.com/limrun-inc/lim/releases) has a [DotSlash](https://dotslash-cli.com/) file named `lim`. Commit it to your repository to give everyone the same version. The first run downloads the right build for macOS, Linux or Windows, with Node.js included.

[Install DotSlash](https://dotslash-cli.com/docs/installation/), then:

```bash
curl -LOSf https://github.com/limrun-inc/lim/releases/download/lim-v0.87.1/lim
chmod +x lim
./lim --version
```

On Windows, run `dotslash lim --version`. If you don't use DotSlash, download the archive for your platform from the same release and run `lim/bin/lim` (`lim\bin\lim.cmd` on Windows). For `lim bazel`, install from npm instead.

## Moving from `@limrun/cli`

The package is now called `lim`. Remove the old one first, because both install a `lim` command:

```bash
npm uninstall -g @limrun/cli
npm install -g lim
```

## Telemetry

The CLI reports which kinds of actions people use, such as logging in or starting a build. After each command it reports the command name, the names of the flags you passed, the exit code, an error code or error class, how long it took, your Node.js version, CPU architecture, shell and terminal app, whether CI or another `lim` started it, and the AI coding agent that ran it, if any. A background process sends each report, so commands never wait for it. Commands that agents run in loops, such as taps, screenshots and status checks, report one success in ten. A command you stop with Ctrl-C may send none. Before you log in, reports carry a random installation ID, stored in `~/.lim/telemetry.json`. Logging in links that ID to your account, and later reports carry your user ID. They never include flag values, command arguments, file or repository paths, hostnames, email addresses, keys or error messages. While reports are on, API requests also name the AI coding agent in their `User-Agent`; set `AI_AGENT` to name yours. Run `lim telemetry disable` to turn both off on this machine, or set `LIM_DISABLE_TELEMETRY=1` or `DO_NOT_TRACK=1`.

## Help

Send feedback with `lim feedback "Your message"`, or see [Support](https://docs.limrun.com/support). To work on the CLI itself, read [CONTRIBUTING.md][contributing].

[contributing]: https://github.com/limrun-inc/lim/blob/main/packages/cli/CONTRIBUTING.md
