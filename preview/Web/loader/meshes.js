// Draws triangles from buffers and shaders of the app's own, which is what its Metal code asks for. Bind group 0 holds
// the buffers of the vertex shader and group 1 those of the fragment shader. Docs/HostProtocol.md describes the steps.

// In the order of the enums in Runtime/SwiftUI/Platform/Metal/MetalTypes.swift.
const topologies = ['point-list', 'line-list', 'line-strip', 'triangle-list', 'triangle-strip']
const comparisons = ['never', 'less', 'equal', 'less-equal', 'greater', 'not-equal', 'greater-equal', 'always']
const cullModes = ['none', 'front', 'back']
const factors = [
  ...['zero', 'one', 'src', 'one-minus-src', 'src-alpha', 'one-minus-src-alpha'],
  ...['dst', 'one-minus-dst', 'dst-alpha', 'one-minus-dst-alpha', 'src-alpha-saturated'],
]
const indexFormats = [undefined, 'uint16', 'uint32']
const depthFormat = 'depth32float'

export function meshes(device, format, textures) {
  const [shaders, pipelines, buffers] = [new Map(), new Map(), new Map()]
  let groups = new Map()
  const list = (r, read) => Array.from({ length: r.int() }, read)

  function group(pipeline, stage, bindings) {
    const mine = bindings.filter((binding) => binding.stage === stage)
    const key = [pipeline.id, stage, ...mine.map((b) => `${b.slot}:${b.buffer}+${b.offset}`)].join(' ')
    if (!groups.has(key)) {
      if (groups.size > 1000) groups.clear()
      const entries = mine.map((b) => ({ binding: b.slot, resource: { buffer: buffers.get(b.buffer), offset: b.offset } }))
      groups.set(key, device.createBindGroup({ layout: pipeline.layouts[stage], entries }))
    }
    return groups.get(key)
  }

  return {
    /** A texture that is only drawn to: with several samples per pixel, or for depth. */
    target(r) {
      const [id, width, height, sampleCount, isDepth] = [r.int(), r.int(), r.int(), r.int(), r.int()]
      const usage = GPUTextureUsage.RENDER_ATTACHMENT
      const texture = device.createTexture({
        size: [width, height],
        format: isDepth ? depthFormat : format,
        sampleCount,
        usage,
      })
      texture.view = texture.createView()
      textures.set(id, texture)
    },

    shaders: (r) => void shaders.set(r.int(), device.createShaderModule({ code: r.text() })),

    pipeline(r) {
      const [id, module, topology, count, hasDepth] = [r.int(), shaders.get(r.int()), r.int(), r.int(), r.int()]
      const [compare, writes, cull, isCounterClockwise] = [r.int(), r.int(), r.int(), r.int()]
      const [stripIndex, blends] = [r.int(), r.int()]
      const [srcColor, dstColor, srcAlpha, dstAlpha] = [r.int(), r.int(), r.int(), r.int()].map((n) => factors[n])
      const blend = {
        color: { srcFactor: srcColor, dstFactor: dstColor },
        alpha: { srcFactor: srcAlpha, dstFactor: dstAlpha },
      }
      const stages = [GPUShaderStage.VERTEX, GPUShaderStage.FRAGMENT].map((visibility) => ({
        entryPoint: r.text(),
        layout: device.createBindGroupLayout({
          entries: list(r, () => ({ binding: r.int(), visibility, buffer: { type: 'read-only-storage' } })),
        }),
      }))
      const layouts = stages.map((stage) => stage.layout)
      const pipeline = device.createRenderPipeline({
        layout: device.createPipelineLayout({ bindGroupLayouts: layouts }),
        vertex: { module, entryPoint: stages[0].entryPoint },
        fragment: { module, entryPoint: stages[1].entryPoint, targets: [{ format, blend: blends ? blend : undefined }] },
        primitive: {
          topology: topologies[topology],
          stripIndexFormat: topologies[topology].endsWith('strip') ? indexFormats[stripIndex] : undefined,
          cullMode: cullModes[cull],
          frontFace: isCounterClockwise ? 'ccw' : 'cw',
        },
        depthStencil: hasDepth
          ? { format: depthFormat, depthCompare: comparisons[compare], depthWriteEnabled: !!writes }
          : undefined,
        multisample: { count },
      })
      pipelines.set(id, { id, layouts, pipeline })
    },

    buffer(r) {
      const { COPY_DST, INDEX, STORAGE } = GPUBufferUsage
      buffers.set(r.int(), device.createBuffer({ size: r.int(), usage: COPY_DST | INDEX | STORAGE }))
    },
    write: (r) => device.queue.writeBuffer(buffers.get(r.int()), r.int(), r.bytes()),
    dropBuffer(r) {
      const id = r.int()
      buffers.get(id)?.destroy()
      buffers.delete(id)
      groups.clear()
    },

    begin(r, encoder) {
      const [color, resolved, depth] = [r.int(), r.int(), r.int()].map((id) => textures.get(id)?.view)
      const clears = r.int()
      const [red, green, blue, alpha] = [r.float(), r.float(), r.float(), r.float()]
      const [clearsDepth, depthClearValue] = [r.int(), r.float()]
      return encoder.beginRenderPass({
        colorAttachments: [
          {
            view: color,
            resolveTarget: resolved,
            loadOp: clears ? 'clear' : 'load',
            clearValue: [red, green, blue, alpha],
            storeOp: resolved ? 'discard' : 'store',
          },
        ],
        depthStencilAttachment: depth && {
          view: depth,
          depthLoadOp: clearsDepth ? 'clear' : 'load',
          depthClearValue,
          depthStoreOp: 'store',
        },
      })
    },

    draw(r, pass) {
      const pipeline = pipelines.get(r.int())
      const [first, count, instances] = [r.int(), r.int(), r.int()]
      const [indices, indexFormat, indexOffset] = [r.int(), indexFormats[r.int()], r.int()]
      const bindings = list(r, () => ({ stage: r.int(), slot: r.int(), buffer: r.int(), offset: r.int() }))
      pass.setPipeline(pipeline.pipeline)
      for (const stage of [0, 1]) pass.setBindGroup(stage, group(pipeline, stage, bindings))
      if (!indexFormat) return pass.draw(count, instances, first)
      pass.setIndexBuffer(buffers.get(indices), indexFormat, indexOffset)
      pass.drawIndexed(count, instances)
    },
  }
}
