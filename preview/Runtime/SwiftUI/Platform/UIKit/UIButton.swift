/// A button with a title, an image or both. Its looks follow iOS only roughly: nothing about them is measured yet.
@MainActor @preconcurrency open class UIButton: UIControl {
    public enum ButtonType: Int, Sendable {
        case custom, system, detailDisclosure, infoLight, infoDark, contactAdd, close
    }
    @MainActor public struct Configuration {
        public struct Background {
            public var image: UIImage?, backgroundColor: UIColor?, cornerRadius: CGFloat = 8, strokeColor: UIColor?,
                strokeWidth: CGFloat = 0, imageContentMode = UIView.ContentMode.scaleToFill
        }
        public var title: String?, attributedTitle: AttributedString?, subtitle: String?, image: UIImage?
        public var imagePadding: CGFloat = 0,
            contentInsets = NSDirectionalEdgeInsets(top: 7, leading: 12, bottom: 7, trailing: 12)
        public var baseForegroundColor: UIColor?, baseBackgroundColor: UIColor?, background = Background(),
            showsActivityIndicator = false
        fileprivate var fill: UIColor?, text: UIColor?
        public static func plain() -> Self { Self() }
        public static func filled() -> Self { Self(fill: .tintColor, text: .white) }
        public static func gray() -> Self { Self(fill: .secondarySystemFill) }
        public static func tinted() -> Self { Self(fill: UIColor.tintColor.withAlphaComponent(0.18)) }
        public static func borderless() -> Self { Self() }
        public static func bordered() -> Self { gray() }
        public static func borderedProminent() -> Self { filled() }
        fileprivate init(fill: UIColor? = nil, text: UIColor? = nil) { (self.fill, self.text) = (fill, text) }
    }
    public let buttonType: ButtonType
    open var configuration: Configuration? { didSet { stateChanged() } }
    open var configurationUpdateHandler: ((UIButton) -> Void)? { didSet { stateChanged() } }
    public let titleLabel: UILabel? = UILabel(), imageView: UIImageView? = UIImageView(frame: .zero)
    private let back = UIImageView(frame: .zero)
    open var contentEdgeInsets = UIEdgeInsets.zero { didSet { setNeedsLayout() } }
    private var titles: [State: String] = [:], colors: [State: UIColor] = [:], images: [State: UIImage] = [:],
        backs: [State: UIImage] = [:]

    public init(type: ButtonType) {
        buttonType = type
        super.init(frame: .zero)
        prepare()
    }
    public override init(frame: CGRect) {
        buttonType = .custom
        super.init(frame: frame)
        prepare()
    }
    public convenience init(configuration: Configuration, primaryAction: UIAction? = nil) {
        self.init(type: .system)
        self.configuration = configuration
        if let primaryAction { addAction(primaryAction, for: .primaryActionTriggered) }
    }
    public convenience init(type: ButtonType, primaryAction: UIAction?) {
        self.init(type: type)
        if let primaryAction {
            setTitle(primaryAction.title, for: .normal)
            setImage(primaryAction.image, for: .normal)
            addAction(primaryAction, for: .primaryActionTriggered)
        }
    }
    public required init?(coder: NSCoder) { nil }
    private func prepare() {
        for view in [back, imageView!, titleLabel!] { addSubview(view) }
        titleLabel!.font = .systemFont(ofSize: 15)
        stateChanged()
    }

    open func setTitle(_ s: String?, for state: State) { set(\.titles, s, state) }
    open func setTitleColor(_ c: UIColor?, for state: State) { set(\.colors, c, state) }
    open func setImage(_ i: UIImage?, for state: State) { set(\.images, i, state) }
    open func setBackgroundImage(_ i: UIImage?, for state: State) { set(\.backs, i, state) }
    open func title(for state: State) -> String? { titles[state] ?? titles[.normal] }
    open func titleColor(for state: State) -> UIColor? { colors[state] ?? colors[.normal] }
    open func image(for state: State) -> UIImage? { images[state] ?? images[.normal] }
    open func backgroundImage(for state: State) -> UIImage? { backs[state] ?? backs[.normal] }
    open var currentTitle: String? { title(for: state) }
    open var currentImage: UIImage? { image(for: state) }
    open var currentBackgroundImage: UIImage? { backgroundImage(for: state) }
    private func set<T>(_ path: ReferenceWritableKeyPath<UIButton, [State: T]>, _ value: T?, _ state: State) {
        self[keyPath: path][state] = value
        stateChanged()
    }

    private var isUpdating = false
    override func stateChanged() {
        if !isUpdating, let configurationUpdateHandler {
            isUpdating = true
            configurationUpdateHandler(self)
            isUpdating = false
        }
        let c = configuration
        let color =
            c?.baseForegroundColor ?? c?.text ?? titleColor(for: state) ?? (buttonType == .custom ? .white : tintColor)
        if let styled = c?.attributedTitle {
            titleLabel?.attributedText = NSAttributedString(string: String(styled.characters))
        } else {
            titleLabel?.text = c?.title ?? currentTitle
        }
        titleLabel?.textColor = isEnabled ? color : .tertiaryLabel
        imageView?.image = c?.image ?? currentImage
        imageView?.tintColor = color
        back.image = c?.background.image ?? currentBackgroundImage
        back.contentMode = c?.background.imageContentMode ?? .scaleToFill
        back.backgroundColor = c?.background.backgroundColor ?? c?.baseBackgroundColor ?? c?.fill
        back.layer.cornerRadius = c?.background.cornerRadius ?? 0
        back.clipsToBounds = c != nil
        alpha = isHighlighted ? 0.4 : 1
        invalidateIntrinsicContentSize()
        super.stateChanged()
    }
    private var edges: UIEdgeInsets {
        guard let c = configuration?.contentInsets else { return contentEdgeInsets }
        return UIEdgeInsets(top: c.top, left: c.leading, bottom: c.bottom, right: c.trailing)
    }
    private var gap: CGFloat {
        imageView?.image == nil || (titleLabel?.text ?? "").isEmpty ? 0 : configuration?.imagePadding ?? 0
    }
    open override var intrinsicContentSize: CGSize {
        let (text, picture) = (titleLabel!.intrinsicContentSize, imageView!.image?.size ?? .zero)
        let e = edges
        return CGSize(
            width: text.width + gap + picture.width + e.left + e.right,
            height: max(text.height, picture.height) + e.top + e.bottom)
    }
    open override func sizeThatFits(_ size: CGSize) -> CGSize { intrinsicContentSize }
    open override func layoutSubviews() {
        back.frame = bounds
        let area = bounds.inset(by: edges)
        var (text, picture) = (titleLabel!.intrinsicContentSize, imageView!.image?.size ?? .zero)
        let share = min(
            1, picture.width > 0 ? area.width / picture.width : 1, picture.height > 0 ? area.height / picture.height : 1
        )
        picture = CGSize(width: picture.width * max(0, share), height: picture.height * max(0, share))
        text.width = max(0, min(text.width, area.width - picture.width - gap))
        let x = area.midX - (picture.width + gap + text.width) / 2
        imageView!.frame = CGRect(origin: CGPoint(x: x, y: area.midY - picture.height / 2), size: picture)
        titleLabel!.frame = CGRect(
            origin: CGPoint(x: x + picture.width + gap, y: area.midY - text.height / 2), size: text)
    }
    override var meaning: Semantics? {
        var s = Semantics(.button)
        s.label = accessibilityLabel ?? titleLabel?.text ?? ""
        return s
    }
}
