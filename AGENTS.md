# Agent Instructions

Make sure to run "./scripts/lint" before pushing a commit.

We use pnpm as our package manager. One `pnpm install` at the root covers every package. The examples are
separate projects that use npm.

## Keep the Go SDK in sync

The Go SDK (github.com/limrun-inc/go-sdk) offers the same instance clients and helpers as this SDK.
A change to either SDK lands in the other one too, in the same piece of work:

- New or changed instance client calls, options, result fields and wire messages
  (`packages/api/src/ios-client.ts`, `packages/api/src/instance-client.ts` and the Go `websocket/ios` and `websocket/android` packages).
- Helpers built on those clients, such as the `xcrun` shims, the Maestro wiring and the Argent bridge.
- Behavior and bug fixes. A bug fixed in one SDK is fixed in both.

Open the two pull requests together and link each from the other. Use the same names, adjusted to each
language's conventions (`startArgentBridge` and `StartArgentBridge`), and the same defaults.

Some files are shared verbatim. Edit both copies and keep them byte-identical:

- The script `xcrunShimSource()` in `packages/api/src/ios-shim.ts` renders without options, and `websocket/ios/shim/xcrun.js`
  in the Go SDK.
- `ARGENT_XCRUN_SHIM` in `packages/api/src/ios-argent.ts` and `websocket/ios/shim/argent-xcrun.js` in the Go SDK.

The CLI in `packages/cli` exists only here. A CLI-only change needs no Go counterpart, but the SDK
calls it uses do.

## The preview is a Swift project

`preview/` has its own rules, tools and tests: read [preview/AGENTS.md](preview/AGENTS.md) before you change it.
`./scripts/lint` and the other root scripts leave it out.

## Where the docs go

`README.md` is the front page of the repository. It shows what each tool does and links on.
Document SDK features in `packages/api/README.md`, which is also the page of `@limrun/api` on npm.

`@limrun/api` also ships `api.md` and, in its `docs` folder, a set of pages from docs.limrun.com.
`packages/api/scripts/utils/bundle-guides.mjs` lists those pages and reads them during a release. Change a
page in the docs, never here. In `packages/api/README.md`, use full URLs for every link except `api.md`.

## Keep the CLI README short

`packages/cli/README.md` is the page people see on npm. It covers installing, a first run and where to read
more. Document new commands and flags in their `--help` text and on docs.limrun.com, not in the README.
