/// Shows an image, or several one after the other.
@MainActor @preconcurrency open class UIImageView: UIView {
    open var image: UIImage? {
        didSet {
            if image?.size != oldValue?.size { invalidateIntrinsicContentSize() }
            if image?.images == nil { stop() } else { startAnimating() }
            setNeedsDisplay()
        }
    }
    open var highlightedImage: UIImage? { didSet { setNeedsDisplay() } }
    open var isHighlighted = false { didSet { setNeedsDisplay() } }
    open var animationImages: [UIImage]?
    /// Zero is 30 pictures a second.
    open var animationDuration: TimeInterval = 0
    /// Zero is without end.
    open var animationRepeatCount = 0
    open private(set) var isAnimating = false
    private var turn = 0, frameImage: UIImage?

    public init(image: UIImage?) {
        super.init(frame: CGRect(origin: .zero, size: image?.size ?? .zero))
        isUserInteractionEnabled = false
        self.image = image
        if image?.images != nil { startAnimating() }
    }
    public convenience init(image: UIImage?, highlightedImage: UIImage?) {
        self.init(image: image)
        self.highlightedImage = highlightedImage
    }
    public override init(frame: CGRect) {
        super.init(frame: frame)
        isUserInteractionEnabled = false
    }
    public required init?(coder: NSCoder) { super.init(coder: coder) }

    open override var intrinsicContentSize: CGSize { image?.size ?? super.intrinsicContentSize }
    open override func sizeThatFits(_ size: CGSize) -> CGSize { image?.size ?? .zero }

    open func startAnimating() {
        let images = image?.images ?? animationImages ?? []
        guard !images.isEmpty, !isAnimating else { return }
        isAnimating = true
        turn += 1
        let turn = turn
        let own = image?.duration ?? 0
        let seconds = image?.images != nil ? own : animationDuration
        let step = max(0.01, (seconds > 0 ? seconds : Double(images.count) / 30) / Double(images.count))
        func show(_ i: Int) {
            guard self.turn == turn else { return }
            if animationRepeatCount > 0, i >= images.count * animationRepeatCount { return stopAnimating() }
            frameImage = images[i % images.count]
            setNeedsDisplay()
            _later(step) { MainActor.assumeIsolated { show(i + 1) } }
        }
        show(0)
    }
    open func stopAnimating() { stop() }
    private func stop() {
        guard isAnimating else { return }
        isAnimating = false
        turn += 1
        frameImage = nil
        setNeedsDisplay()
    }

    private var shown: UIImage? { frameImage ?? (isHighlighted ? highlightedImage ?? image : image) }
    /// The image needs no drawing. A subclass can give the layer something else.
    open override func display(_ layer: CALayer) {}
    override var contents: (Contents, CGRect)? {
        guard bounds.width > 0, bounds.height > 0 else { return nil }
        if needsDisplay {
            needsDisplay = false
            display(layer)
        }
        if layer.shown != nil { return super.contents }
        guard let image = shown else { return nil }
        let place = contentMode.place(image.size, in: bounds)
        let tint = Fill.color((image.tint ?? tintColor).color.rgba(currentTraits))
        let isTemplate = image.renderingMode == .alwaysTemplate || image.tint != nil
        switch image.src {
        case .symbol(let name):
            let symbol = Symbol.find(name, currentTraits, weight: image.symbolWeight)
            let natural = symbol.place(17)
            let (across, down) = (place.width / natural.size.width, place.height / natural.size.height)
            let ink = CGRect(
                x: place.minX + natural.ink.minX * across, y: place.minY + natural.ink.minY * down,
                width: natural.ink.width * across, height: natural.ink.height * down)
            return (.symbol(symbol.drawing, tint), symbol.drawn(in: natural.ink, stretchedTo: ink))
        case .asset(let name):
            guard let asset = Assets.m.images[name] else { return nil }
            var made = ImageContents(url: (currentTraits.colorScheme == .dark ? asset.dark : nil) ?? asset.light)
            if isTemplate || (image.renderingMode == .automatic && asset.template == true) { made.tint = tint }
            return (.image(made), place)
        case .url(let address, _):
            return (.image(ImageContents(url: address)), place)
        case .picture(let picture, _):
            var made = ImageContents(picture)
            if isTemplate { made.tint = tint }
            return (.image(made), place)
        }
    }
}
