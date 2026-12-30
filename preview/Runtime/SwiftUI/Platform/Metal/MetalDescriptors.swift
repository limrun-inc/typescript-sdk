/// A list whose places exist from the start, as Metal's descriptors have them.
public final class _MetalAttachments<Attachment: AnyObject> {
    private var list: [Int: Attachment] = [:]
    private let make: () -> Attachment
    init(_ make: @escaping () -> Attachment) { self.make = make }
    public subscript(index: Int) -> Attachment! {
        get {
            if let known = list[index] { return known }
            let new = make()
            list[index] = new
            return new
        }
        set { list[index] = newValue }
    }
}
public typealias MTLRenderPipelineColorAttachmentDescriptorArray =
    _MetalAttachments<MTLRenderPipelineColorAttachmentDescriptor>
public typealias MTLRenderPassColorAttachmentDescriptorArray = _MetalAttachments<MTLRenderPassColorAttachmentDescriptor>

public final class MTLRenderPipelineColorAttachmentDescriptor {
    public var pixelFormat = MTLPixelFormat.invalid
    public var isBlendingEnabled = false
    public var sourceRGBBlendFactor = MTLBlendFactor.one, destinationRGBBlendFactor = MTLBlendFactor.zero
    public var sourceAlphaBlendFactor = MTLBlendFactor.one, destinationAlphaBlendFactor = MTLBlendFactor.zero
}

public final class MTLRenderPipelineDescriptor {
    public init() {}
    public var label: String?
    public var vertexFunction: MTLFunction?, fragmentFunction: MTLFunction?
    public let colorAttachments = MTLRenderPipelineColorAttachmentDescriptorArray { .init() }
    public var depthAttachmentPixelFormat = MTLPixelFormat.invalid
    public var rasterSampleCount = 1
}

public final class MTLDepthStencilDescriptor {
    public init() {}
    public var label: String?
    public var depthCompareFunction = MTLCompareFunction.always
    public var isDepthWriteEnabled = false
}

public class MTLRenderPassAttachmentDescriptor {
    public var texture: MTLTexture?, resolveTexture: MTLTexture?
    public var loadAction = MTLLoadAction.dontCare, storeAction = MTLStoreAction.dontCare
}
public final class MTLRenderPassColorAttachmentDescriptor: MTLRenderPassAttachmentDescriptor {
    public var clearColor = MTLClearColor()
}
public final class MTLRenderPassDepthAttachmentDescriptor: MTLRenderPassAttachmentDescriptor {
    public var clearDepth = 1.0
}
public final class MTLRenderPassDescriptor {
    public init() {}
    public let colorAttachments = MTLRenderPassColorAttachmentDescriptorArray { .init() }
    public var depthAttachment: MTLRenderPassDepthAttachmentDescriptor! = .init()
}
