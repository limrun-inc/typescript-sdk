# Contributing

Propose changes through a pull request. This repository uses [pnpm](https://pnpm.io/installation).

| Folder                         | What it holds                                                 |
| ------------------------------ | ------------------------------------------------------------- |
| [`packages/api`](packages/api) | The TypeScript SDK                                            |
| [`packages/cli`](packages/cli) | The CLI. See [its guide](packages/cli/CONTRIBUTING.md)        |
| `packages/*`                   | The other npm packages                                        |
| [`preview`](preview)           | The SwiftUI preview. See [its guide](preview/CONTRIBUTING.md) |
| [`examples`](examples)         | Projects that use the published packages                      |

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

Release Please opens a release pull request for the SDK. Merging it publishes `@limrun/api` to npm. The other packages
are published by hand with their own [workflows](https://github.com/limrun-inc/lim/actions).
