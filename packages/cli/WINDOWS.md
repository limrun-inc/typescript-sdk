# Windows instances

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

## Run commands and apps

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

To give every later `run` the same environment variables, set them once with `lim windows setenv KEY=VALUE`.

## Move files and reach servers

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

## Install apps

Install an app from an `.msi` or `.exe` installer, a portable `.exe`, or a zip or tar.gz of the app's folder, as a
local file or folder, an asset name or a URL. Installers run silently where the instance knows their switches, and
apps land in the user's `%LOCALAPPDATA%\Programs` and the Start menu; `lim windows install --help` says which `.exe`
runs how. `--launch-mode` opens the app once installed:

```bash
lim windows install ./dist/MyApp --launch-mode ForegroundIfRunning
lim windows install ./MyApp.msi
lim windows install --asset-name preview/my-app/pr-12-windows
```

## Use the screen

Drive the screen. Coordinates are pixels of `lim windows screenshot`, from the top-left corner:

```bash
lim windows screenshot screen.jpg
lim windows tap 640 360                    # Click (--right for a context menu)
lim windows type "hello" --enter
lim windows press-key r --modifier meta    # meta is the Windows key
lim windows scroll down --amount 600 --coordinate 640,400
lim windows drag --from 200,300 --to 600,300   # Also lim windows swipe
```

## Record the screen

Record the screen while you drive it. Recordings have no sound; stop downloads the MP4, and `--presigned-url`
also has the instance upload it:

```bash
lim windows record start                 # Prints the recording ID
lim windows record stop -o run.mp4       # Stops the latest recording
lim windows record start --persist       # Uploaded when it stops or the instance ends
lim windows recordings                   # Lists persisted recordings with download URLs
```

## Use apps by element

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

## Keep changes with snapshots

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

## Flags for `windows create`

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

To send the instance's traffic through a proxy, pass `--proxy` to `lim windows create`. See `lim windows create --help` and [Proxies](https://docs.limrun.com/networking/proxies).

## Run an installer

`lim run windows` installs an app from a downloadable MSI or unattended EXE installer and opens it. The
installer runs with administrator rights in the VM, so use a trusted source. It must add a launchable app.
If the app is already installed, find its ID with `lim windows list-apps` and open it with
`lim windows launch-app`.

```bash
lim run windows --install-url https://example.com/app.msi
```

This creates a new instance. To use one that is already running, add `--id <ID>`.
