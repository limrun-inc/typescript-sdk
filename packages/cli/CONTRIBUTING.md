# Contributing to the CLI

The CLI lives in `packages/cli` and builds on the SDK in `packages/api`. Both use pnpm.

## Set up

```bash
# From the repository root
./scripts/bootstrap
pnpm --filter lim... build
```

The dots also build the packages that the CLI uses, the SDK among them. Its `node_modules` links to those folders, so
the CLI always runs with the SDK in your checkout.

The build also copies the agent skills from [limrun-inc/skills](https://github.com/limrun-inc/skills) into
`packages/cli/bundled-skills/` when that folder is missing. Delete the folder to get the latest release of the skills.

## Announce a feature

When a release adds something people would look for, such as a new command, put it in `whatsNew` of
`package.json` with the version that ships it, in place of the feature before. Older versions of `lim`
show it when they say that an update is out. Keep it to one line of at most 120 ASCII characters.

## Run your changes

```bash
cd packages/cli
pnpm build && node bin/run.js <command>

# Or watch in one terminal and run in another
pnpm exec tsc --watch
node bin/run.js ios list
```

## Test with local SDK changes (`limx`)

Most CLI changes also touch the SDK (`@limrun/api`). The `limx-from` helper builds both from a
checkout and installs a separate `limx` binary that runs that build, so it never clashes with a
real `lim` on your PATH.

```bash
# From the repo root (first run also installs the global `limx-from`)
./scripts/limx-from

# limx now runs the local SDK + CLI build
limx ios list
limx --where          # prints which checkout limx points at

# Point limx at another worktree (builds it first)
limx-from /path/to/other-worktree

# Stop using limx
limx-from --unlink
```

Iterating after the initial link:

- SDK change: `pnpm --filter @limrun/api build`
- CLI change: `pnpm --filter lim build`

`limx --version` and `--help` still call themselves `lim`; that's expected.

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
