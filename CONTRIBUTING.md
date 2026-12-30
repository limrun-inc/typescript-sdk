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
./scripts/bootstrap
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

Release Please keeps one release pull request open with the next versions and changelogs. It reads them from the titles
of merged pull requests, so start yours with a type:

| Title                          | Release                   |
| ------------------------------ | ------------------------- |
| `feat: …`                      | Minor version             |
| `fix: …`, `perf: …`, `docs: …` | Patch version             |
| `chore: …`, `ci: …`, `test: …` | None                      |
| Any other text                 | None, so the change waits |

Merging the release pull request publishes the packages in it to npm, except for the CLI. For the CLI, wait until the
SDK is on npm, then run [Publish lim CLI](https://github.com/limrun-inc/lim/actions/workflows/publish-cli.yaml).
`@limrun/detox` and `@limrun/xdelta3-wasm` are published by hand.
