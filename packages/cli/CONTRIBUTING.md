# Contributing to the CLI

The CLI lives in `packages/cli` and builds on the SDK at the root of this repository. Both use Yarn 1.

## Set up

```bash
# From the repository root
yarn install --frozen-lockfile
cd packages/cli
yarn install --frozen-lockfile
yarn build
```

`yarn build` in `packages/cli` builds the SDK first. It also copies the agent skills from
[limrun-inc/skills](https://github.com/limrun-inc/skills) into `bundled-skills/` when that folder is
missing. Delete the folder to get the latest release of the skills.

## Announce a feature

When a release adds something people would look for, such as a new command, put it in `whatsNew` of
`package.json` with the version that ships it, in place of the feature before. Older versions of `lim`
show it when they say that an update is out. Keep it to one line of at most 120 ASCII characters.

## Run your changes

```bash
yarn build && node bin/run.js <command>

# Or watch in one terminal and run in another
npx tsc --watch
node bin/run.js ios list
```

## Test with local SDK changes (`limx`)

Most CLI changes also touch the SDK (`@limrun/api`). A plain build of the CLI
uses the published SDK from the registry. The `limx-from` helper builds both the SDK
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

## Debug a session

`lim session start` runs a background process per instance. Its socket and files are in
`~/.lim/sessions/<hashed-instance-id>/`.

## Point the CLI at another environment

Set `LIM_API_ENDPOINT` and `LIM_CONSOLE_ENDPOINT`, or the same settings in `~/.lim/config.yaml`:

| Key                | Default                      | Description                    |
| ------------------ | ---------------------------- | ------------------------------ |
| `api-endpoint`     | `https://api.limrun.com`     | API base URL                   |
| `console-endpoint` | `https://console.limrun.com` | Console that `lim login` opens |

Flags win over environment variables, and environment variables win over the file.
