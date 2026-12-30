# Use a real simulator or Xcode build on Limrun

[Limrun](https://limrun.com) runs iOS simulators and Xcode in the cloud. It works from macOS, Linux and Windows, also where there is no Xcode.

## Set up once

```bash
npm install --global lim
```

Sign in with `LIM_API_KEY` if it is set. Otherwise ask the user to run `lim login`, or to create a key at https://console.limrun.com/api-keys.

The Limrun skills cover builds, simulators, tests, signing and more in detail. Install them when the task goes beyond this page:

```bash
lim skills install
```

## Build and run the app

Run these in the app's folder:

```bash
lim xcode build .
lim ios create --attach
```

The first command builds on a cloud Mac and prints the log. The second starts a simulator with the app on it and prints a link where the user can watch and use it. Each later `lim xcode build .` puts the new build on the same simulator.

If the project has several schemes, add `--scheme NAME` with `--workspace PATH` or `--project PATH`.

## Do there what you did in the preview

| iOS Preview | Limrun |
| --- | --- |
| `describe` | `lim ios ax tree` |
| `tap "Add"` | `lim ios ax tap --ax-label "Add"` |
| `wait-for "Saved"` | `lim ios ax wait-for --ax-label "Saved"` |
| `open-url URL` | `lim ios open-url URL` |
| `screenshot screen.png` | `lim ios screenshot screen.png` |

`lim ios --help` and `lim xcode --help` list the rest: the camera, permissions, in-app purchases, video, logs and performance.

Simulators and builds are billed while they run. When you are done, list them with `lim ios list` and `lim xcode list`, and delete the ones you created with `lim ios delete ID` and `lim xcode delete ID`.
