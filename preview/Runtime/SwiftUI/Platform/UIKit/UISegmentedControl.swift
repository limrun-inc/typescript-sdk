import Components

/// Drawn by the same component as a `Picker` with segments.
@MainActor @preconcurrency open class UISegmentedControl: UIControl {
    public static let noSegment = -1
    private let segments = Components.SegmentedControl()
    private var labels: [UILabel] = []
    open var selectedSegmentIndex = noSegment { didSet { relabel() } }
    open var isMomentary = false, apportionsSegmentWidthsByContent = false
    open var selectedSegmentTintColor: UIColor?
    open var numberOfSegments: Int { labels.count }

    public override init(frame: CGRect) {
        super.init(frame: frame)
        hugging.down = .defaultHigh
        segments.changed = { [weak self] i in
            guard let self else { return }
            selectedSegmentIndex = i
            sendActions(for: [.valueChanged, .primaryActionTriggered])
            if isMomentary { selectedSegmentIndex = Self.noSegment }
        }
    }
    public convenience init(items: [Any]?) {
        self.init(frame: .zero)
        for item in items ?? [] { insertSegment(withTitle: item as? String, at: numberOfSegments, animated: false) }
        frame.size = intrinsicContentSize
    }
    public required init?(coder: NSCoder) { nil }

    open func insertSegment(withTitle title: String?, at index: Int, animated: Bool) {
        let label = UILabel()
        label.text = title
        label.textAlignment = .center
        labels.insert(label, at: min(max(0, index), labels.count))
        addSubview(label)
        relabel()
    }
    open func removeSegment(at index: Int, animated: Bool) {
        guard labels.indices.contains(index) else { return }
        labels.remove(at: index).removeFromSuperview()
        relabel()
    }
    open func removeAllSegments() { while !labels.isEmpty { removeSegment(at: 0, animated: false) } }
    open func setTitle(_ title: String?, forSegmentAt index: Int) {
        labels[index].text = title
        relabel()
    }
    open func titleForSegment(at index: Int) -> String? { labels[index].text }
    open func setTitleTextAttributes(_ attributes: [NSAttributedString.Key: Any]?, for state: UIControl.State) {}

    private func relabel() {
        for (i, label) in labels.enumerated() {
            label.font = .systemFont(ofSize: 13, weight: i == selectedSegmentIndex ? .semibold : .medium)
        }
        invalidateIntrinsicContentSize()
        setNeedsLayout()
    }
    private func prepare() {
        segments.count = labels.count
        segments.selected = labels.indices.contains(selectedSegmentIndex) ? selectedSegmentIndex : nil
        segments.labelWidth = labels.map(\.intrinsicContentSize.width).max() ?? 0
        for (i, label) in labels.enumerated() { segments.name(i, label.text) }
    }
    open override var intrinsicContentSize: CGSize {
        prepare()
        return segments.sizeThatFits(width: nil, height: nil)
    }
    open override func sizeThatFits(_ size: CGSize) -> CGSize { intrinsicContentSize }
    open override func layoutSubviews() {
        super.layoutSubviews()
        prepare()
        for (i, label) in labels.enumerated() { label.frame = segments.segment(i, of: bounds.size) }
    }
    override var component: Component? {
        prepare()
        segments.appearance = appearance
        return segments
    }
}
