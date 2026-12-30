/// A shader that Sources/PreviewCompiler translated.
public struct _ShaderFunction {
    let name: String, isFragment: Bool, buffers: [Int], parameters: [String]?
    public init(name: String, isFragment: Bool, buffers: [Int], parameters: [String]?) {
        self.name = name
        self.isFragment = isFragment
        self.buffers = buffers
        self.parameters = parameters
    }
}
public struct _ShaderLibrary {
    let functions: [_ShaderFunction], code: String
    public init(functions: [_ShaderFunction], code: String) {
        self.functions = functions
        self.code = code
    }
}
/// The app's Metal files. The generated `main` sets this before the app starts.
nonisolated(unsafe) public var _shaders: _ShaderLibrary?

/// Metal on top of WebGPU. Everything becomes steps for the page: see Docs/HostProtocol.md.
final class GraphicsDevice: MTLDevice {
    nonisolated(unsafe) static let shared = GraphicsDevice()
    /// Steps that make things. They go to the page before the drawing that uses them.
    var commands = CommandList()
    private var library: MetalLibrary?

    var name: String { "WebGPU" }
    func makeCommandQueue() -> (any MTLCommandQueue)? { CommandQueue() }
    func makeDefaultLibrary() -> (any MTLLibrary)? {
        if library == nil, let source = _shaders {
            library = MetalLibrary(source)
        }
        return library
    }
    func makeBuffer(length: Int, options: MTLResourceOptions) -> (any MTLBuffer)? {
        length > 0 ? MemoryBuffer(length) : nil
    }
    func makeBuffer(bytes: UnsafeRawPointer, length: Int, options: MTLResourceOptions) -> (any MTLBuffer)? {
        let buffer = makeBuffer(length: length, options: options)
        buffer?.contents().copyMemory(from: bytes, byteCount: length)
        return buffer
    }
    func makeRenderPipelineState(descriptor d: MTLRenderPipelineDescriptor) throws -> any MTLRenderPipelineState {
        guard let vertex = d.vertexFunction as? MetalFunction else {
            throw MetalFailure("A pipeline needs a vertex function.")
        }
        guard let fragment = d.fragmentFunction as? MetalFunction else {
            throw MetalFailure("Pipelines without a fragment function are not supported in the web preview yet.")
        }
        guard supportsTextureSampleCount(d.rasterSampleCount) else {
            throw MetalFailure("The web preview supports 1 or 4 samples, not \(d.rasterSampleCount).")
        }
        return RenderPipeline(d, vertex, fragment)
    }
    func makeDepthStencilState(descriptor: MTLDepthStencilDescriptor) -> (any MTLDepthStencilState)? {
        DepthState(descriptor)
    }
    func supportsTextureSampleCount(_ count: Int) -> Bool { count == 1 || count == 4 }
}

final class MetalLibrary: MTLLibrary {
    let id = GraphicsNames.next()
    private let source: _ShaderLibrary
    private var generation: Int?
    init(_ source: _ShaderLibrary) { self.source = source }
    /// Sends the shaders if the page does not have them.
    func send(_ steps: inout CommandList) {
        if generation == GraphicsNames.generation { return }
        generation = GraphicsNames.generation
        steps.begin(.shaders, id)
        // Only effects have a layer to read.
        steps.add(source.code + "fn layerSample(p: vec2f) -> vec4f { return vec4f(0); }")
    }
    var functionNames: [String] { source.functions.map(\.name) }
    func makeFunction(name: String) -> (any MTLFunction)? {
        source.functions.first { $0.name == name }.map { MetalFunction(self, $0) }
    }
}
final class MetalFunction: MTLFunction {
    let library: MetalLibrary, function: _ShaderFunction
    init(_ library: MetalLibrary, _ function: _ShaderFunction) {
        self.library = library
        self.function = function
    }
    var name: String { function.name }
    var functionType: MTLFunctionType { function.isFragment ? .fragment : .vertex }
}

final class DepthState: MTLDepthStencilState {
    let label: String?, compare: MTLCompareFunction, writes: Bool
    init(_ d: MTLDepthStencilDescriptor) {
        (label, compare, writes) = (d.label, d.depthCompareFunction, d.isDepthWriteEnabled)
    }
}

/// WebGPU fixes more in a pipeline than Metal does, so one of these stands for several of the page's. They are made
/// the first time something is drawn with them.
final class RenderPipeline: MTLRenderPipelineState {
    struct Variant: Hashable {
        var topology: MTLPrimitiveType, compare: MTLCompareFunction, writes: Bool, cull: MTLCullMode
        var winding: MTLWinding, stripIndex: Int
    }
    let label: String?, vertex: MetalFunction, fragment: MetalFunction
    private let samples: Int, hasDepth: Bool, blends: Bool, factors: [MTLBlendFactor]
    private var variants: [Variant: Int] = [:], generation = 0

    init(_ d: MTLRenderPipelineDescriptor, _ vertex: MetalFunction, _ fragment: MetalFunction) {
        (label, self.vertex, self.fragment) = (d.label, vertex, fragment)
        (samples, hasDepth) = (d.rasterSampleCount, d.depthAttachmentPixelFormat != .invalid)
        let color = d.colorAttachments[0]!
        blends = color.isBlendingEnabled
        factors = [
            color.sourceRGBBlendFactor, color.destinationRGBBlendFactor, color.sourceAlphaBlendFactor,
            color.destinationAlphaBlendFactor,
        ]
    }

    func id(_ v: Variant) -> Int {
        if generation != GraphicsNames.generation {
            generation = GraphicsNames.generation
            variants = [:]
        }
        if let known = variants[v] { return known }
        let id = GraphicsNames.next()
        variants[v] = id
        var steps = CommandList()
        vertex.library.send(&steps)
        steps.begin(
            .meshPipeline, id, vertex.library.id, Int(v.topology.rawValue), samples, hasDepth ? 1 : 0,
            Int(v.compare.rawValue), v.writes ? 1 : 0, Int(v.cull.rawValue), Int(v.winding.rawValue), v.stripIndex,
            blends ? 1 : 0)
        for f in factors { steps.add(Int(f.rawValue)) }
        for f in [vertex.function, fragment.function] {
            // The translator ends every name in "_", so that none is a word of WGSL.
            steps.add(f.name + "_")
            steps.add(f.buffers.count)
            for b in f.buffers { steps.add(b) }
        }
        GraphicsDevice.shared.commands.append(steps)
        return id
    }
}

final class MemoryBuffer: MTLBuffer {
    let id = GraphicsNames.next(), length: Int
    var label: String?
    private let memory: UnsafeMutableRawPointer
    /// Buffers hold whole groups of 16 bytes, so that the last struct in one is complete.
    private let size: Int
    /// What the page has.
    private var sent: UnsafeMutableRawPointer?, generation = 0

    init(_ length: Int) {
        self.length = length
        size = (length + 15) / 16 * 16
        memory = .allocate(byteCount: size, alignment: 16)
        memory.initializeMemory(as: UInt8.self, repeating: 0, count: size)
    }
    deinit {
        memory.deallocate()
        if let sent {
            sent.deallocate()
            GraphicsDevice.shared.commands.begin(.dropBuffer, id)
        }
    }
    func contents() -> UnsafeMutableRawPointer { memory }

    /// Sends the contents to the page if they changed since the last time.
    func send(_ steps: inout CommandList) {
        if sent == nil || generation != GraphicsNames.generation {
            generation = GraphicsNames.generation
            steps.begin(.buffer, id, size)
            if sent == nil { sent = .allocate(byteCount: size, alignment: 16) }
        } else if memcmp(sent!, memory, size) == 0 {
            return
        }
        sent!.copyMemory(from: memory, byteCount: size)
        steps.begin(.write, id, 0)
        steps.add([UInt8](UnsafeRawBufferPointer(start: memory, count: size)))
    }
}

final class GraphicsTexture: MTLTexture {
    let id = GraphicsNames.next(), width: Int, height: Int, sampleCount: Int, pixelFormat: MTLPixelFormat

    /// With `isShown`, the layers can show it. Others are only drawn to.
    init(_ width: Int, _ height: Int, _ format: MTLPixelFormat, samples: Int = 1, isShown: Bool = false) {
        (self.width, self.height, pixelFormat, sampleCount) = (width, height, format, samples)
        if isShown {
            GraphicsDevice.shared.commands.begin(.texture, id, width, height)
        } else {
            GraphicsDevice.shared.commands.begin(.target, id, width, height, samples, format == .depth32Float ? 1 : 0)
        }
    }
    deinit { GraphicsDevice.shared.commands.begin(.dropTexture, id) }
}
