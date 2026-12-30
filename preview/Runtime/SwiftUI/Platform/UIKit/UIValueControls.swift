import Components

/// Drawn by the same component as `Toggle`.
@MainActor @preconcurrency open class UISwitch: UIControl {
    private let knob = Components.Switch()
    open var isOn = false { didSet { _viewChanged() } }
    open var onTintColor: UIColor? { didSet { _viewChanged() } }
    open var thumbTintColor: UIColor?
    public override init(frame: CGRect) {
        super.init(frame: CGRect(origin: frame.origin, size: Components.Switch.size))
        hugging = (.defaultHigh, .defaultHigh)
        knob.changed = { [weak self] in
            self?.isOn = $0
            self?.sendActions(for: [.valueChanged, .primaryActionTriggered])
        }
    }
    public required init?(coder: NSCoder) { nil }
    open func setOn(_ on: Bool, animated: Bool) { isOn = on }
    open override var intrinsicContentSize: CGSize { Components.Switch.size }
    open override func sizeThatFits(_ size: CGSize) -> CGSize { Components.Switch.size }
    override var component: Component? {
        knob.appearance = appearance
        knob.isOn = isOn
        knob.onColor = onTintColor?.color.rgba(currentTraits)
        knob.label = accessibilityLabel
        return knob
    }
}

/// Drawn by the same component as SwiftUI's `Slider`.
@MainActor @preconcurrency open class UISlider: UIControl {
    private let track = Components.Slider()
    open var minimumValue: Float = 0 { didSet { setValue(value, animated: false) } }
    open var maximumValue: Float = 1 { didSet { setValue(value, animated: false) } }
    open var minimumTrackTintColor: UIColor? { didSet { _viewChanged() } }
    open var maximumTrackTintColor: UIColor?, thumbTintColor: UIColor?
    /// Whether to report every step of a drag, or only where it ends.
    open var isContinuous = true
    open var value: Float = 0 {
        didSet {
            value = min(max(value, minimumValue), max(minimumValue, maximumValue))
            _viewChanged()
        }
    }
    public override init(frame: CGRect) {
        super.init(frame: frame)
        hugging.down = .defaultHigh
        track.changed = { [weak self] in
            guard let self else { return }
            value = minimumValue + Float($0) * (maximumValue - minimumValue)
            if isContinuous { sendActions(for: .valueChanged) }
        }
        track.edited = { [weak self] in
            guard let self else { return }
            if !$0, !isContinuous { sendActions(for: .valueChanged) }
            sendActions(for: $0 ? .touchDown : .touchUpInside)
        }
    }
    public required init?(coder: NSCoder) { nil }
    open func setValue(_ value: Float, animated: Bool) { self.value = value }
    open override var intrinsicContentSize: CGSize { CGSize(width: UIView.noIntrinsicMetric, height: 34) }
    override var component: Component? {
        track.appearance = appearance
        if let color = minimumTrackTintColor { track.appearance.tint = color.color.rgba(currentTraits) }
        track.value = maximumValue > minimumValue ? Double((value - minimumValue) / (maximumValue - minimumValue)) : 0
        track.label = accessibilityLabel
        return track
    }
}

/// Drawn by the same component as `ProgressView` with a value.
@MainActor @preconcurrency open class UIProgressView: UIView {
    public enum Style: Int, Sendable { case `default`, bar }
    private let bar = Components.ProgressBar()
    public let progressViewStyle: Style
    open var progress: Float = 0 { didSet { _viewChanged() } }
    open var progressTintColor: UIColor? { didSet { _viewChanged() } }
    open var trackTintColor: UIColor?
    public init(progressViewStyle: Style) {
        self.progressViewStyle = progressViewStyle
        super.init(frame: .zero)
        hugging.down = .defaultHigh
    }
    public convenience override init(frame: CGRect) {
        self.init(progressViewStyle: .default)
        self.frame = frame
    }
    public required init?(coder: NSCoder) { nil }
    open func setProgress(_ progress: Float, animated: Bool) { self.progress = progress }
    open override var intrinsicContentSize: CGSize { CGSize(width: UIView.noIntrinsicMetric, height: 4) }
    override var component: Component? {
        bar.appearance = appearance
        if let color = progressTintColor { bar.appearance.tint = color.color.rgba(currentTraits) }
        bar.value = Double(progress)
        return bar
    }
}
