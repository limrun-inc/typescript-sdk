![Limrun Xdelta3 WASM](https://raw.githubusercontent.com/limrun-inc/lim/main/.github/cover-xdelta3-wasm.png)

# @limrun/xdelta3-wasm

Makes a small patch that turns an old version of a file into a new one, with [xdelta3](https://github.com/jmacd/xdelta) compiled to WebAssembly. [`@limrun/api`](https://www.npmjs.com/package/@limrun/api) uses it to upload only what changed in a file.

It reads and writes in chunks, so a large file never has to fit in WASM memory.

## Install

```sh
npm install @limrun/xdelta3-wasm
```

## API

```ts
import { encode } from '@limrun/xdelta3-wasm';

const source = {
  size,
  async read(offset: number, into: Uint8Array) {
    // Fill `into` with bytes from source at offset.
    return bytesRead;
  },
};

for await (const chunk of encode(targetChunks, source)) {
  // Write patch chunk.
}
```

The output is a plain VCDIFF stream accepted by `xdelta3 -d`.

## Build

From a fresh checkout of `lim`, install JavaScript dependencies and
initialize the upstream xdelta submodule:

```sh
pnpm install
git submodule update --init --recursive packages/xdelta3-wasm/native/xdelta
```

Install and activate Emscripten before rebuilding the WASM module. One local
setup option is:

```sh
brew install emscripten
```

Then build the package:

```sh
cd packages/xdelta3-wasm
pnpm build
```

`build` compiles `native/xdelta/xdelta3/xdelta3.c` and `native/xd3w.c`
into `native/build/xdelta3-stream.wasm`, embeds that WASM into
`src/wasm-embedded.ts`, and runs `tsc` to produce `dist/`. The
`native/build/` directory is generated and ignored; `src/wasm-embedded.ts` is
the source file consumed by the TypeScript package.

For a TypeScript-only rebuild that uses the already embedded WASM, run:

```sh
pnpm exec tsc
```

## xdelta submodule

The upstream xdelta repository is checked out as a git submodule under
`native/xdelta` for maintainable rebuilds without copying upstream source into
this repository.

See `native/README.md` for the upstream URL, branch, commit, and
update procedure.
