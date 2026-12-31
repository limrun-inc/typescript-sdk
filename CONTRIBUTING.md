# Contributing

Propose changes through a pull request. This repository uses [pnpm](https://pnpm.io/installation).

| Folder                         | What it holds                                          |
| ------------------------------ | ------------------------------------------------------ |
| [`packages/api`](packages/api) | The TypeScript SDK                                     |
| [`packages/cli`](packages/cli) | The CLI. See [its guide](packages/cli/CONTRIBUTING.md) |
| `packages/*`                   | The other npm packages                                 |
| [`examples`](examples)         | Projects that use the published packages               |

## Set up

```sh
pnpm install
```

This installs the dependencies of every package. The examples are separate projects: run `npm install` in the folder
of the one you want to run.

## Work on the SDK

```sh
cd packages/api
pnpm build
pnpm test
```

To use your build in another project, run `npm link` in `packages/api/dist`, then `npm link @limrun/api` in the project.

## Before you push

From the repository root:

```sh
pnpm format
pnpm lint
```

## Releases

Release Please keeps one release pull request open with the next versions and changelogs. It releases a package when a
commit on `main` changes its folder, and the title of that commit decides the version:

| Title                                         | Release                   |
| --------------------------------------------- | ------------------------- |
| `feat: …`                                     | Minor version             |
| `fix: …`, `perf: …`, `docs: …`                | Patch version             |
| `chore: …`, `ci: …`, `test: …`, `refactor: …` | None                      |
| Any other text                                | None, so the change waits |

Give your pull request such a title, and check it again when you squash: for a pull request with one commit, GitHub
suggests the title of the commit instead.

Merging the release pull request publishes the packages in it to npm, except for the CLI. When the other packages are on
npm, run [Publish lim CLI](https://github.com/limrun-inc/lim/actions/workflows/publish-cli.yaml) and choose the new
`lim-v…` tag as the branch, so that it builds exactly what was released. If another publish fails, use "Re-run failed
jobs" on that run.

`@limrun/detox` and `@limrun/xdelta3-wasm` are published by hand.
