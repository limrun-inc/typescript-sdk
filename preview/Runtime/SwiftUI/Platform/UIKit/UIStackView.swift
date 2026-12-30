/// Puts views in a row or a column. The rules are in Specs/Platform/UIKit.md.
@MainActor @preconcurrency open class UIStackView: UIView {
    public enum Distribution: Int, Sendable { case fill, fillEqually, fillProportionally, equalSpacing, equalCentering }
    public enum Alignment: Int, Sendable {
        case fill, leading, firstBaseline, center, trailing, lastBaseline
        public static let top = Self.leading, bottom = Self.trailing
    }
    open var axis = NSLayoutConstraint.Axis.horizontal { didSet { changed() } }
    open var distribution = Distribution.fill { didSet { changed() } }
    open var alignment = Alignment.fill { didSet { changed() } }
    open var spacing: CGFloat = 0 { didSet { changed() } }
    open var isLayoutMarginsRelativeArrangement = false { didSet { changed() } }
    open override var layoutMargins: UIEdgeInsets { didSet { changed() } }
    public private(set) var arrangedSubviews: [UIView] = []
    private var gaps: [ObjectIdentifier: CGFloat] = [:]
    public static let spacingUseDefault = CGFloat.greatestFiniteMagnitude,
        spacingUseSystem = CGFloat.greatestFiniteMagnitude / 2

    public convenience init(arrangedSubviews views: [UIView]) {
        self.init(frame: .zero)
        for view in views { addArrangedSubview(view) }
    }
    public override init(frame: CGRect) { super.init(frame: frame) }
    public required init(coder: NSCoder) { super.init(coder: coder)! }

    open func addArrangedSubview(_ view: UIView) { insertArrangedSubview(view, at: arrangedSubviews.count) }
    open func insertArrangedSubview(_ view: UIView, at index: Int) {
        arrangedSubviews.removeAll { $0 === view }
        if view.superview !== self { addSubview(view) }
        view.translatesAutoresizingMaskIntoConstraints = false
        arrangedSubviews.insert(view, at: min(index, arrangedSubviews.count))
        changed()
    }
    /// The view stays inside this one, as in UIKit.
    open func removeArrangedSubview(_ view: UIView) {
        arrangedSubviews.removeAll { $0 === view }
        changed()
    }
    open override func willRemoveSubview(_ view: UIView) {
        arrangedSubviews.removeAll { $0 === view }
        super.willRemoveSubview(view)
    }
    open func setCustomSpacing(_ spacing: CGFloat, after view: UIView) {
        gaps[ObjectIdentifier(view)] =
            spacing == Self.spacingUseDefault ? nil : spacing == Self.spacingUseSystem ? 8 : spacing
        changed()
    }
    open func customSpacing(after view: UIView) -> CGFloat { gaps[ObjectIdentifier(view)] ?? Self.spacingUseDefault }
    private func changed() {
        setNeedsLayout()
        invalidateIntrinsicContentSize()
    }

    // MARK: Sizes

    private var shown: [UIView] { arrangedSubviews.filter { !$0.isHidden } }
    private var margins: UIEdgeInsets { isLayoutMarginsRelativeArrangement ? layoutMargins : .zero }
    private func gap(after view: UIView) -> CGFloat { gaps[ObjectIdentifier(view)] ?? spacing }
    private var isRow: Bool { axis == .horizontal }

    /// What the view's own constraints fix, or what it wants. Nil if it has no size of its own.
    private func size(_ view: UIView, _ axis: NSLayoutConstraint.Axis, width: CGFloat? = nil) -> CGFloat? {
        let attribute: NSLayoutConstraint.Attribute = axis == .horizontal ? .width : .height
        let own = view.links.filter { $0.firstItem === view && $0.firstAttribute == attribute && $0.secondItem == nil }
        if let fixed = own.first(where: { $0.relation == .equal }) { return fixed.constant }
        let size = view.fitting(width: axis == .vertical ? width : nil)
        var wanted = axis == .horizontal ? size.width : size.height
        for limit in own {
            wanted = limit.relation == .lessThanOrEqual ? min(wanted, limit.constant) : max(wanted, limit.constant)
        }
        return wanted < 0 ? nil : wanted
    }
    private func size(width: CGFloat?) -> CGSize {
        let (views, margins) = (shown, margins)
        let inner = width.map { max(0, $0 - margins.left - margins.right) }
        let across = views.map { size($0, .horizontal) ?? 0 }
        let down = views.enumerated().map {
            size($1, .vertical, width: isRow ? across[$0] : inner ?? across.max()) ?? 0
        }
        let between = views.dropLast().map(gap).reduce(0, +)
        func total(_ sizes: [CGFloat]) -> CGFloat {
            (distribution == .fillEqually ? (sizes.max() ?? 0) * CGFloat(sizes.count) : sizes.reduce(0, +)) + between
        }
        // Hidden views take up no length, but the stack stays as wide as they are.
        let hidden = arrangedSubviews.filter(\.isHidden).map { size($0, isRow ? .vertical : .horizontal) ?? 0 }
        let breadth = ((isRow ? down : across) + hidden).max() ?? 0
        return CGSize(
            width: (isRow ? total(across) : breadth) + margins.left + margins.right,
            height: (isRow ? breadth : total(down)) + margins.top + margins.bottom)
    }
    open override var intrinsicContentSize: CGSize { size(width: nil) }
    open override func sizeThatFits(_ size: CGSize) -> CGSize { self.size(width: size.width) }
    override func fitting(width: CGFloat?) -> CGSize { withOwnLengths(size(width: width)) }

    open override func layoutSubviews() {
        super.layoutSubviews()
        let (views, margins) = (shown, margins)
        guard !views.isEmpty else { return }
        let area = CGRect(
            x: margins.left, y: margins.top, width: max(0, bounds.width - margins.left - margins.right),
            height: max(0, bounds.height - margins.top - margins.bottom))
        let (length, breadth) = isRow ? (area.width, area.height) : (area.height, area.width)
        let other: NSLayoutConstraint.Axis = isRow ? .vertical : .horizontal
        func across(_ view: UIView, _ long: CGFloat) -> CGFloat {
            guard let own = size(view, other, width: isRow ? long : nil) else { return breadth }
            return alignment == .fill ? breadth : min(breadth, own)
        }
        let wanted = views.map { size($0, axis, width: isRow ? nil : across($0, 0)) }
        var sizes = wanted.map { $0 ?? 0 }
        var between = views.dropLast().map(gap)
        let free = length - between.reduce(0, +)
        let extra = free - sizes.reduce(0, +)
        switch distribution {
        case .fillEqually: sizes = sizes.map { _ in max(0, free / CGFloat(views.count)) }
        case .fillProportionally:
            let total = sizes.reduce(0, +)
            // The gaps count as well, and the last view takes what that leaves.
            let factor = length / max(1, total + length - free)
            sizes = sizes.map { total > 0 ? $0 * factor : max(0, free) / CGFloat(views.count) }
            sizes[sizes.count - 1] += free - sizes.reduce(0, +)
        case .equalSpacing where extra > 0: between = between.map { $0 + extra / CGFloat(between.count) }
        case .equalCentering where extra > 0 && !between.isEmpty:
            let step = (length - (sizes[0] + sizes[sizes.count - 1]) / 2) / CGFloat(between.count)
            between = between.indices.map { step - (sizes[$0] + sizes[$0 + 1]) / 2 }
        default:
            // One view takes what is left over or missing: the one that minds the least.
            let minds = views.enumerated().map { i, view in
                wanted[i] == nil
                    ? -1
                    : extra > 0
                        ? view.contentHuggingPriority(for: axis).rawValue
                        : view.contentCompressionResistancePriority(for: axis).rawValue
            }
            let one = minds.indices.min { minds[$0] < minds[$1] }!
            sizes[one] = max(0, sizes[one] + extra)
        }
        var at = isRow ? area.minX : area.minY
        for (i, view) in views.enumerated() {
            let wide = across(view, sizes[i])
            let rest = breadth - wide
            let start =
                (isRow ? area.minY : area.minX)
                + (alignment == .center ? rest / 2 : [.trailing, .lastBaseline].contains(alignment) ? rest : 0)
            view.frame =
                isRow
                ? CGRect(x: at, y: start, width: sizes[i], height: wide)
                : CGRect(x: start, y: at, width: wide, height: sizes[i])
            at += sizes[i] + (i < between.count ? between[i] : 0)
        }
    }
}
