import CHost

@MainActor public protocol MTKViewDelegate: AnyObject {
    func mtkView(_ view: MTKView, drawableSizeWillChange size: CGSize)
    func draw(in view: MTKView)
}

final class ViewDrawable: CAMetalDrawable {
    let shown: GraphicsTexture
    var texture: any MTLTexture { shown }
    init(_ shown: GraphicsTexture) { self.shown = shown }
}

/// A view that Metal draws in, for every frame unless told otherwise.
@MainActor open class MTKView: UIView, FrameDrawing {
    public var device: (any MTLDevice)?
    public weak var delegate: (any MTKViewDelegate)?
    public var colorPixelFormat = MTLPixelFormat.bgra8Unorm
    public var depthStencilPixelFormat = MTLPixelFormat.invalid { didSet { targets = nil } }
    public var sampleCount = 1 { didSet { targets = nil } }
    public var clearColor = MTLClearColor()
    public var clearDepth = 1.0
    /// Drawing follows the browser's frames, whatever this says.
    public var preferredFramesPerSecond = 60
    public var isPaused = false { didSet { if !isPaused { host_frame(0) } } }
    public var enableSetNeedsDisplay = false
    public var autoResizeDrawable = true
    /// In pixels.
    public var drawableSize = CGSize.zero {
        didSet {
            guard drawableSize != oldValue else { return }
            targets = nil
            needsDraw = true
            delegate?.mtkView(self, drawableSizeWillChange: drawableSize)
        }
    }

    private struct Targets { var shown: ViewDrawable, samples: GraphicsTexture?, depth: GraphicsTexture? }
    private var targets: Targets?
    private var needsDraw = true

    public init(frame: CGRect, device: (any MTLDevice)?) {
        self.device = device
        super.init(frame: frame)
    }
    public required init(coder: NSCoder) { super.init(frame: .zero) }

    private func makeTargets() -> Targets? {
        let (w, h) = (Int(drawableSize.width), Int(drawableSize.height))
        guard device != nil, w > 0, h > 0 else { return nil }
        if targets == nil {
            targets = Targets(
                shown: ViewDrawable(GraphicsTexture(w, h, colorPixelFormat, isShown: true)),
                samples: sampleCount > 1 ? GraphicsTexture(w, h, colorPixelFormat, samples: sampleCount) : nil,
                depth: depthStencilPixelFormat == .invalid
                    ? nil : GraphicsTexture(w, h, depthStencilPixelFormat, samples: sampleCount))
        }
        return targets
    }
    public var currentDrawable: (any CAMetalDrawable)? { makeTargets()?.shown }
    public var currentRenderPassDescriptor: MTLRenderPassDescriptor? {
        guard let targets = makeTargets() else { return nil }
        let d = MTLRenderPassDescriptor()
        let color = d.colorAttachments[0]!
        color.texture = targets.samples ?? targets.shown.shown
        color.resolveTexture = targets.samples == nil ? nil : targets.shown.shown
        color.clearColor = clearColor
        color.loadAction = .clear
        color.storeAction = targets.samples == nil ? .store : .multisampleResolve
        d.depthAttachment.texture = targets.depth
        d.depthAttachment.loadAction = .clear
        d.depthAttachment.clearDepth = clearDepth
        return d
    }

    open func draw() { draw(bounds) }
    /// Subclasses can draw here instead of having a delegate.
    open override func draw(_ rect: CGRect) { delegate?.draw(in: self) }

    open override func setNeedsDisplay() {
        needsDraw = true
        host_frame(1)
    }
    open override func layoutSubviews() { fit() }
    /// The page can change how many pixels a point has, so this is asked for with every render.
    func fit() {
        if autoResizeDrawable {
            let scale = contentScaleFactor
            drawableSize = CGSize(
                width: (frame.width * scale).rounded(), height: (frame.height * scale).rounded())
        }
    }

    var wantsFrame: Bool {
        drawableSize.width > 0 && drawableSize.height > 0 && !isHidden
            && (enableSetNeedsDisplay ? needsDraw : !isPaused)
    }
    func restart() {
        targets = nil
        drawFrame()
    }
    func drawFrame() {
        needsDraw = false
        let shown = targets?.shown
        draw(bounds)
        // The layer has to show the texture that was drawn to.
        if targets?.shown !== shown { _viewChanged() }
    }
    override var contents: (Contents, CGRect)? {
        makeTargets().map { (.texture($0.shown.shown.id, isOpaque: true), bounds) }
    }
    override func appeared() { FrameClock.add(self) }
    override func disappeared() { FrameClock.remove(self) }
}
