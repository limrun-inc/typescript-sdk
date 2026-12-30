@MainActor @preconcurrency public final class UIActivityIndicatorView: UIView {
    public enum Style: Int, Sendable { case medium = 100, large = 101 }
    public var style: Style { didSet { invalidateIntrinsicContentSize() } }
    public var color: UIColor! = .systemGray { didSet { _viewChanged() } }
    public var hidesWhenStopped = true { didSet { _viewChanged(from: oldValue, to: hidesWhenStopped) } }
    public private(set) var isAnimating = false
    private let wheel = ActivityIndicator()
    public init(style: Style) {
        self.style = style
        super.init(frame: CGRect(x: 0, y: 0, width: style == .large ? 37 : 20, height: style == .large ? 37 : 20))
        hugging = (.defaultHigh, .defaultHigh)
    }
    public convenience override init(frame: CGRect) {
        self.init(style: .medium)
        self.frame = frame
    }
    public required init?(coder: NSCoder) { nil }
    public override var intrinsicContentSize: CGSize {
        let side: CGFloat = style == .large ? 37 : 20
        return CGSize(width: side, height: side)
    }
    public override func sizeThatFits(_ size: CGSize) -> CGSize { intrinsicContentSize }
    public func startAnimating() {
        isAnimating = true
        _viewChanged()
    }
    public func stopAnimating() {
        isAnimating = false
        _viewChanged()
    }
    override var component: Component? {
        guard isAnimating || !hidesWhenStopped else { return nil }
        (wheel.side, wheel.color) = (intrinsicContentSize.width, color.color.rgba(currentTraits))
        return wheel
    }
}
