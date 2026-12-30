final class CommandQueue: MTLCommandQueue {
    var label: String?
    /// Holds the small values that encoders are given directly. Every command buffer writes it anew.
    private(set) var values = GraphicsNames.next()
    private var size = 0, generation = 0

    func makeCommandBuffer() -> (any MTLCommandBuffer)? { CommandBuffer(self) }
    func send(_ bytes: [UInt8], _ steps: inout CommandList) {
        if bytes.isEmpty { return }
        if generation != GraphicsNames.generation {
            generation = GraphicsNames.generation
            size = 0
        }
        if bytes.count > size {
            if size > 0 { steps.begin(.dropBuffer, values) }
            size = max(1 << 14, bytes.count * 2)
            steps.begin(.buffer, values, size)
        }
        steps.begin(.write, values, 0)
        steps.add(bytes)
    }
}

final class CommandBuffer: MTLCommandBuffer {
    var label: String?
    let queue: CommandQueue
    var steps = CommandList(), values: [UInt8] = [], buffers: [Int: MemoryBuffer] = [:]
    private var drawable: ViewDrawable?, handlers: [(any MTLCommandBuffer) -> Void] = []
    init(_ queue: CommandQueue) { self.queue = queue }

    func makeRenderCommandEncoder(descriptor d: MTLRenderPassDescriptor) -> (any MTLRenderCommandEncoder)? {
        let color = d.colorAttachments[0]!
        guard let texture = color.texture as? GraphicsTexture else { return nil }
        let depth = d.depthAttachment?.texture as? GraphicsTexture
        steps.begin(
            .beginScene, texture.id, (color.resolveTexture as? GraphicsTexture)?.id ?? 0, depth?.id ?? 0,
            color.loadAction == .clear ? 1 : 0)
        let c = color.clearColor
        for part in [c.red, c.green, c.blue, c.alpha] { steps.add(part) }
        steps.add(d.depthAttachment?.loadAction == .load ? 0 : 1)
        steps.add(d.depthAttachment?.clearDepth ?? 1)
        return CommandEncoder(self)
    }
    func present(_ drawable: any MTLDrawable) { self.drawable = drawable as? ViewDrawable }
    func addCompletedHandler(_ block: @escaping (any MTLCommandBuffer) -> Void) { handlers.append(block) }

    func commit() {
        let device = GraphicsDevice.shared
        var all = CommandList()
        for b in buffers.values.sorted(by: { $0.id < $1.id }) { b.send(&all) }
        queue.send(values, &all)
        // What was made since the last time goes first, and may have been made for this.
        device.commands.append(all)
        device.commands.append(steps)
        device.commands.send()
        if drawable != nil { MainActor.assumeIsolated { LayerClock.needsDisplay = true } }
        if handlers.isEmpty { return }
        Task { @MainActor in for h in handlers { h(self) } }
    }
}

final class CommandEncoder: MTLRenderCommandEncoder {
    private struct Binding { var buffer: Int, offset: Int }
    var label: String?
    private let target: CommandBuffer
    private var pipeline: RenderPipeline?, depth: DepthState?, cull = MTLCullMode.none, winding = MTLWinding.clockwise
    private var vertex: [Int: Binding] = [:], fragment: [Int: Binding] = [:]
    init(_ target: CommandBuffer) { self.target = target }

    func setRenderPipelineState(_ state: any MTLRenderPipelineState) { pipeline = state as? RenderPipeline }
    func setDepthStencilState(_ state: (any MTLDepthStencilState)?) { depth = state as? DepthState }
    func setCullMode(_ mode: MTLCullMode) { cull = mode }
    func setFrontFacing(_ winding: MTLWinding) { self.winding = winding }

    private func binding(_ buffer: (any MTLBuffer)?, _ offset: Int) -> Binding? {
        guard let buffer = buffer as? MemoryBuffer else { return nil }
        precondition(offset % 256 == 0, "The offset of a buffer must be a multiple of 256 in the web preview.")
        target.buffers[buffer.id] = buffer
        return Binding(buffer: buffer.id, offset: offset)
    }
    private func binding(_ bytes: UnsafeRawPointer, _ length: Int) -> Binding {
        func pad(to n: Int) {
            target.values.append(contentsOf: repeatElement(0, count: (n - target.values.count % n) % n))
        }
        pad(to: 256)
        let offset = target.values.count
        target.values.append(contentsOf: UnsafeRawBufferPointer(start: bytes, count: length))
        pad(to: 16)
        return Binding(buffer: target.queue.values, offset: offset)
    }
    func setVertexBuffer(_ buffer: (any MTLBuffer)?, offset: Int, index: Int) {
        vertex[index] = binding(buffer, offset)
    }
    func setVertexBytes(_ bytes: UnsafeRawPointer, length: Int, index: Int) { vertex[index] = binding(bytes, length) }
    func setFragmentBuffer(_ buffer: (any MTLBuffer)?, offset: Int, index: Int) {
        fragment[index] = binding(buffer, offset)
    }
    func setFragmentBytes(_ bytes: UnsafeRawPointer, length: Int, index: Int) {
        fragment[index] = binding(bytes, length)
    }

    func drawPrimitives(type: MTLPrimitiveType, vertexStart: Int, vertexCount: Int, instanceCount: Int) {
        draw(type, vertexStart, vertexCount, instanceCount, indices: 0, format: 0, offset: 0)
    }
    func drawIndexedPrimitives(
        type: MTLPrimitiveType, indexCount: Int, indexType: MTLIndexType, indexBuffer: any MTLBuffer,
        indexBufferOffset: Int, instanceCount: Int
    ) {
        guard let buffer = indexBuffer as? MemoryBuffer else { return }
        target.buffers[buffer.id] = buffer
        draw(
            type, 0, indexCount, instanceCount, indices: buffer.id, format: indexType == .uint16 ? 1 : 2,
            offset: indexBufferOffset)
    }
    private func draw(
        _ type: MTLPrimitiveType, _ start: Int, _ count: Int, _ instances: Int, indices: Int, format: Int, offset: Int
    ) {
        guard let pipeline else { preconditionFailure("Set a pipeline state before drawing.") }
        guard count > 0, instances > 0 else { return }
        let id = pipeline.id(
            .init(
                topology: type, compare: depth?.compare ?? .always, writes: depth?.writes ?? false, cull: cull,
                winding: winding, stripIndex: format))
        target.steps.begin(.drawMesh, id, start, count, instances, indices, format, offset)
        let stages = [(pipeline.vertex, vertex), (pipeline.fragment, fragment)]
        target.steps.add(stages.reduce(0) { $0 + $1.0.function.buffers.count })
        for (stage, (shader, bound)) in stages.enumerated() {
            for slot in shader.function.buffers {
                guard let b = bound[slot] else {
                    preconditionFailure("\(shader.name) reads buffer \(slot), and nothing was set there.")
                }
                for n in [stage, slot, b.buffer, b.offset] { target.steps.add(n) }
            }
        }
    }
    func endEncoding() { target.steps.begin(.endPass) }
}
