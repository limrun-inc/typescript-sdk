# Contributing

Propose changes through a pull request. This repository uses [`yarn@v1`](https://classic.yarnpkg.com/lang/en/docs/install).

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

This installs the tools for the whole repository and the dependencies of the SDK. Every other package has its own
dependencies: run `yarn install` in its folder.

## Work on the SDK

```sh
cd packages/api
yarn build
yarn test
```

To use your build in another project, run `yarn link` in `packages/api/dist`, then `yarn link @limrun/api` in the project.

## Before you push

From the repository root:

```sh
yarn format
yarn lint
```

## Releases

Release Please opens a release pull request for the SDK. Merging it publishes `@limrun/api` to npm. The other packages
are published by hand with their own [workflows](https://github.com/limrun-inc/lim/actions).
