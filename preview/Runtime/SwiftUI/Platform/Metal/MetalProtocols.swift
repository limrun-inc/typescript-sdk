public protocol MTLDevice: AnyObject {
    var name: String { get }
    func makeCommandQueue() -> (any MTLCommandQueue)?
    func makeDefaultLibrary() -> (any MTLLibrary)?
    func makeBuffer(length: Int, options: MTLResourceOptions) -> (any MTLBuffer)?
    func makeBuffer(bytes: UnsafeRawPointer, length: Int, options: MTLResourceOptions) -> (any MTLBuffer)?
    func makeRenderPipelineState(descriptor: MTLRenderPipelineDescriptor) throws -> any MTLRenderPipelineState
    func makeDepthStencilState(descriptor: MTLDepthStencilDescriptor) -> (any MTLDepthStencilState)?
    func supportsTextureSampleCount(_ count: Int) -> Bool
}
extension MTLDevice {
    public func makeBuffer(length: Int) -> (any MTLBuffer)? { makeBuffer(length: length, options: []) }
    public func makeBuffer(bytes: UnsafeRawPointer, length: Int) -> (any MTLBuffer)? {
        makeBuffer(bytes: bytes, length: length, options: [])
    }
}

public protocol MTLLibrary: AnyObject {
    var functionNames: [String] { get }
    func makeFunction(name: String) -> (any MTLFunction)?
}
public protocol MTLFunction: AnyObject {
    var name: String { get }
    var functionType: MTLFunctionType { get }
}
public protocol MTLRenderPipelineState: AnyObject { var label: String? { get } }
public protocol MTLDepthStencilState: AnyObject { var label: String? { get } }

public protocol MTLBuffer: AnyObject {
    var length: Int { get }
    /// The memory behind the buffer. What it holds when a command buffer is committed is what gets drawn.
    func contents() -> UnsafeMutableRawPointer
    var label: String? { get set }
}
public protocol MTLTexture: AnyObject {
    var width: Int { get }
    var height: Int { get }
    var pixelFormat: MTLPixelFormat { get }
    var sampleCount: Int { get }
}
public protocol MTLDrawable: AnyObject {}
public protocol CAMetalDrawable: MTLDrawable { var texture: any MTLTexture { get } }

public protocol MTLCommandQueue: AnyObject {
    var label: String? { get set }
    func makeCommandBuffer() -> (any MTLCommandBuffer)?
}
public protocol MTLCommandBuffer: AnyObject {
    var label: String? { get set }
    func makeRenderCommandEncoder(descriptor: MTLRenderPassDescriptor) -> (any MTLRenderCommandEncoder)?
    func present(_ drawable: any MTLDrawable)
    func addCompletedHandler(_ block: @escaping (any MTLCommandBuffer) -> Void)
    func commit()
}
public protocol MTLRenderCommandEncoder: AnyObject {
    var label: String? { get set }
    func setRenderPipelineState(_ pipelineState: any MTLRenderPipelineState)
    func setDepthStencilState(_ depthStencilState: (any MTLDepthStencilState)?)
    func setCullMode(_ cullMode: MTLCullMode)
    func setFrontFacing(_ frontFacingWinding: MTLWinding)
    func setVertexBuffer(_ buffer: (any MTLBuffer)?, offset: Int, index: Int)
    func setVertexBytes(_ bytes: UnsafeRawPointer, length: Int, index: Int)
    func setFragmentBuffer(_ buffer: (any MTLBuffer)?, offset: Int, index: Int)
    func setFragmentBytes(_ bytes: UnsafeRawPointer, length: Int, index: Int)
    func drawPrimitives(type: MTLPrimitiveType, vertexStart: Int, vertexCount: Int, instanceCount: Int)
    func drawIndexedPrimitives(
        type: MTLPrimitiveType, indexCount: Int, indexType: MTLIndexType, indexBuffer: any MTLBuffer,
        indexBufferOffset: Int, instanceCount: Int)
    func endEncoding()
}
extension MTLRenderCommandEncoder {
    public func drawPrimitives(type: MTLPrimitiveType, vertexStart: Int, vertexCount: Int) {
        drawPrimitives(type: type, vertexStart: vertexStart, vertexCount: vertexCount, instanceCount: 1)
    }
    public func drawIndexedPrimitives(
        type: MTLPrimitiveType, indexCount: Int, indexType: MTLIndexType, indexBuffer: any MTLBuffer,
        indexBufferOffset: Int
    ) {
        drawIndexedPrimitives(
            type: type, indexCount: indexCount, indexType: indexType, indexBuffer: indexBuffer,
            indexBufferOffset: indexBufferOffset, instanceCount: 1)
    }
}

public func MTLCreateSystemDefaultDevice() -> (any MTLDevice)? { GraphicsDevice.shared }
