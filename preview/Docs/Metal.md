# Metal

SwiftUI's `colorEffect`, `distortionEffect` and `layerEffect` work with `[[ stitchable ]]` functions. The runtime draws the view into a texture and runs the function over it: see `Runtime/Layers/Rendering/ShaderEffect.swift` and `Tests/Apps/Effects`.

Apps can draw with Metal in the preview. `Examples/Canyon` is a 3D game that does.

```
Shaders.metal ──► Sources/PreviewCompiler/Shaders ──► WGSL in the app ─┐
Swift calls   ──► Runtime/SwiftUI/Platform/Metal  ──► drawing steps ───┴─► Web/loader/meshes.js ──► WebGPU
```

- **Shaders** are translated while the app is built. `ShaderTranslator` reads the code once and writes WGSL. What it does not know is an error with the file, line and column, never a guess.
- **The API** has Metal's names and turns calls into steps for the page. A command buffer sends its steps when it is committed.
- **`MTKView`** draws into a texture that a layer shows, so views and glass on top of it work like on any other layer. It draws after SwiftUI has placed the views of a frame.

## What works

| | |
| --- | --- |
| Views | `MTKView` with a delegate or a subclass, `isPaused`, `enableSetNeedsDisplay`, 1 or 4 samples, a depth buffer |
| Pipelines | One color attachment, blending, depth comparison, culling |
| Data | `MTLBuffer`, `setVertexBytes`, `setFragmentBytes`, instances, 16 and 32-bit indices |
| `simd` | Vectors, `simd_float4x4`, `simd_float3x3` and their usual functions |
| Shader files | Several. Every file sees its own `#define`s |
| Shader functions | `[[ stitchable ]]` for effects, `vertex` and `fragment` with buffers and `[[stage_in]]`, functions of your own, `#define` without parameters |
| Shader types | `float`, `half` (as `float`), `int`, `uint`, `bool`, their vectors, matrices, arrays, structs, `packed_float3` in buffers |

## What does not

- Textures, samplers, compute, and drawing to anything but the view
- Vertex descriptors: read the buffer by `[[vertex_id]]` instead
- Headers shared with Swift, `makeLibrary(source:)`, templates, `switch`, two functions of one name
- `preferredFramesPerSecond`: drawing follows the browser's frames

Two things differ from Metal:

- The offset of a buffer must be a multiple of 256. Otherwise the app stops and says so.
- `?:` works out both sides, because WGSL's `select` does.

## Checking it against iOS

`Scripts/record-ios.sh` compiles the same `.metal` file with Apple's compiler, which Xcode installs separately:

```bash
xcodebuild -downloadComponent MetalToolchain
```

`Examples/Canyon/Scenarios/fly.scenario` compares the first picture of the game.
