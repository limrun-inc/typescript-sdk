public struct UILayoutPriority: RawRepresentable, Hashable, Sendable {
    public let rawValue: Float
    public init(rawValue: Float) { self.rawValue = rawValue }
    public init(_ n: Float) { rawValue = n }
    public static let required = Self(1000), defaultHigh = Self(750), defaultLow = Self(250),
        fittingSizeLevel = Self(50)
}

/// Says how one edge, middle or size of a view follows from another's.
@MainActor @preconcurrency public final class NSLayoutConstraint: NSObject {
    public enum Relation: Int, Sendable { case lessThanOrEqual = -1, equal, greaterThanOrEqual }
    public enum Axis: Int, Sendable { case horizontal, vertical }
    public enum Attribute: Int, Sendable {
        case left = 1, right, top, bottom, leading, trailing, width, height, centerX, centerY
        case notAnAttribute = 0
        var axis: Axis { [.top, .bottom, .height, .centerY].contains(self) ? .vertical : .horizontal }
        /// How much of the size to add to the start to get here. Nil for the size itself.
        var share: CGFloat? {
            switch self {
            case .left, .top, .leading: 0
            case .centerX, .centerY: 0.5
            case .right, .bottom, .trailing: 1
            case .width, .height, .notAnAttribute: nil
            }
        }
    }
    public private(set) weak var firstItem: UIView?
    public private(set) weak var secondItem: UIView?
    let firstPart: UILayoutGuide.Part, secondPart: UILayoutGuide.Part
    public let firstAttribute: Attribute, secondAttribute: Attribute, relation: Relation, multiplier: CGFloat
    public var constant: CGFloat { didSet { changed() } }
    public var priority = UILayoutPriority.required { didSet { changed() } }
    public var identifier: String?
    public init(
        item: Any, attribute: Attribute, relatedBy relation: Relation, toItem other: Any?, attribute second: Attribute,
        multiplier: CGFloat, constant: CGFloat
    ) {
        firstItem = item as? UIView ?? (item as? UILayoutGuide)?.owningView
        secondItem = other as? UIView ?? (other as? UILayoutGuide)?.owningView
        firstPart = (item as? UILayoutGuide)?.part ?? .whole
        secondPart = (other as? UILayoutGuide)?.part ?? .whole
        (firstAttribute, secondAttribute, self.relation) = (attribute, second, relation)
        (self.multiplier, self.constant) = (multiplier, constant)
    }
    public var isActive = false {
        didSet {
            guard isActive != oldValue else { return }
            for view in [firstItem, secondItem].compactMap({ $0 }) {
                view.links.removeAll { $0 === self }
                if isActive { view.links.append(self) }
            }
            changed()
        }
    }
    private func changed() {
        for view in [firstItem, secondItem].compactMap({ $0 }) {
            view.setNeedsLayout()
            view.superview?.setNeedsLayout()
        }
    }
    public static func activate(_ all: [NSLayoutConstraint]) { for c in all { c.isActive = true } }
    public static func deactivate(_ all: [NSLayoutConstraint]) { for c in all { c.isActive = false } }
}

@MainActor @preconcurrency public class NSLayoutAnchor<Kind>: NSObject {
    /// A view, or a guide in one.
    let item: Any?
    let attribute: NSLayoutConstraint.Attribute
    init(_ item: Any?, _ attribute: NSLayoutConstraint.Attribute) { (self.item, self.attribute) = (item, attribute) }
    func make(_ r: NSLayoutConstraint.Relation, _ other: NSLayoutAnchor?, _ times: CGFloat, _ plus: CGFloat)
        -> NSLayoutConstraint
    {
        NSLayoutConstraint(
            item: item as Any, attribute: attribute, relatedBy: r, toItem: other?.item,
            attribute: other?.attribute ?? .notAnAttribute, multiplier: times, constant: plus)
    }
    public func constraint(equalTo a: NSLayoutAnchor, constant: CGFloat = 0) -> NSLayoutConstraint {
        make(.equal, a, 1, constant)
    }
    public func constraint(greaterThanOrEqualTo a: NSLayoutAnchor, constant: CGFloat = 0) -> NSLayoutConstraint {
        make(.greaterThanOrEqual, a, 1, constant)
    }
    public func constraint(lessThanOrEqualTo a: NSLayoutAnchor, constant: CGFloat = 0) -> NSLayoutConstraint {
        make(.lessThanOrEqual, a, 1, constant)
    }
}
public enum _XAxis {}
public enum _YAxis {}
public enum _Dimension {}
public typealias NSLayoutXAxisAnchor = NSLayoutAnchor<_XAxis>
public typealias NSLayoutYAxisAnchor = NSLayoutAnchor<_YAxis>
@MainActor @preconcurrency public final class NSLayoutDimension: NSLayoutAnchor<_Dimension> {
    public func constraint(equalToConstant n: CGFloat) -> NSLayoutConstraint { make(.equal, nil, 0, n) }
    public func constraint(greaterThanOrEqualToConstant n: CGFloat) -> NSLayoutConstraint {
        make(.greaterThanOrEqual, nil, 0, n)
    }
    public func constraint(lessThanOrEqualToConstant n: CGFloat) -> NSLayoutConstraint {
        make(.lessThanOrEqual, nil, 0, n)
    }
    public func constraint(equalTo a: NSLayoutDimension, multiplier: CGFloat, constant: CGFloat = 0)
        -> NSLayoutConstraint
    {
        make(.equal, a, multiplier, constant)
    }
}

/// An area of a view to lay out by: what bars leave free of it, what is within its margins, what a scroll view shows, or
/// all of its content.
@MainActor @preconcurrency public final class UILayoutGuide: NSObject {
    public internal(set) weak var owningView: UIView?
    enum Part: Hashable {
        case whole, safe, margins, frame, content
        /// A strip of the safe area, along its left or right edge.
        case bar(isLeft: Bool, width: CGFloat)
    }
    let part: Part
    init(_ view: UIView?, _ part: Part = .whole) { (owningView, self.part) = (view, part) }
}
@MainActor @preconcurrency public protocol _LayoutItem {}
extension UIView: _LayoutItem {
    public var safeAreaLayoutGuide: UILayoutGuide { UILayoutGuide(self, .safe) }
    public var layoutMarginsGuide: UILayoutGuide { UILayoutGuide(self, .margins) }
    public var readableContentGuide: UILayoutGuide { UILayoutGuide(self, .margins) }

    /// A part of a view that content can keep to.
    public struct LayoutRegion: Sendable {
        /// Which edges also stay clear of the screen's round corners. Has no effect here.
        public enum AdaptivityAxis: Sendable { case horizontal, vertical }
        let part: UILayoutGuide.Part
        public static func safeArea(cornerAdaptation axis: AdaptivityAxis? = nil) -> Self { Self(part: .safe) }
        public static func margins(cornerAdaptation axis: AdaptivityAxis? = nil) -> Self { Self(part: .margins) }
        public static func readableContent(cornerAdaptation axis: AdaptivityAxis? = nil) -> Self {
            Self(part: .margins)
        }
        /// Room for a bar at one side.
        public static func bar(onEdge edge: NSDirectionalRectEdge, extent: CGFloat) -> Self {
            Self(part: .bar(isLeft: edge == .leading, width: extent))
        }
    }
    public func layoutGuide(for region: LayoutRegion) -> UILayoutGuide { UILayoutGuide(self, region.part) }
}
extension UILayoutGuide: _LayoutItem {}
extension _LayoutItem {
    public var leftAnchor: NSLayoutXAxisAnchor { .init(self, .left) }
    public var rightAnchor: NSLayoutXAxisAnchor { .init(self, .right) }
    public var leadingAnchor: NSLayoutXAxisAnchor { .init(self, .leading) }
    public var trailingAnchor: NSLayoutXAxisAnchor { .init(self, .trailing) }
    public var centerXAnchor: NSLayoutXAxisAnchor { .init(self, .centerX) }
    public var topAnchor: NSLayoutYAxisAnchor { .init(self, .top) }
    public var bottomAnchor: NSLayoutYAxisAnchor { .init(self, .bottom) }
    public var centerYAnchor: NSLayoutYAxisAnchor { .init(self, .centerY) }
    public var widthAnchor: NSLayoutDimension { .init(self, .width) }
    public var heightAnchor: NSLayoutDimension { .init(self, .height) }
}

/// Finds frames that make constraints hold, by working out one edge after the other. It never weighs constraints against
/// each other, so of those that cannot all hold the first ones win.
@MainActor enum LayoutSolver {
    /// What is known of a view along one axis. Any two give the rest.
    private struct Known {
        var facts: [(share: CGFloat, at: CGFloat)] = [], size: CGFloat?
        var start: CGFloat? {
            if let size { return facts.first.map { $0.at - $0.share * size } }
            return nil
        }
        mutating func learn(_ share: CGFloat?, _ value: CGFloat) -> Bool {
            guard let share else {
                if size == nil {
                    size = value
                    return true
                }
                return false
            }
            guard facts.count < 2, !facts.contains(where: { $0.share == share }), !(size != nil && !facts.isEmpty)
            else {
                return false
            }
            facts.append((share, value))
            if facts.count == 2, size == nil { size = (facts[1].at - facts[0].at) / (facts[1].share - facts[0].share) }
            return true
        }
        func value(_ share: CGFloat?) -> CGFloat? {
            guard let share else { return size }
            if let fact = facts.first(where: { $0.share == share }) { return fact.at }
            guard let start, let size else { return nil }
            return start + share * size
        }
    }

    private struct Key: Hashable {
        var view: ObjectIdentifier, part: UILayoutGuide.Part, axis: NSLayoutConstraint.Axis
        @MainActor init(_ view: UIView, _ axis: NSLayoutConstraint.Axis, _ part: UILayoutGuide.Part = .whole) {
            (self.view, self.part, self.axis) = (ObjectIdentifier(view), part, axis)
        }
    }

    static func place(subviewsOf parent: UIView) {
        let free = parent.subviews.filter { !$0.translatesAutoresizingMaskIntoConstraints }
        guard !free.isEmpty else { return }
        let known = solve(free, in: parent, width: parent.placed.width, height: parent.placed.height)
        for view in free {
            let (x, y) = (known[Key(view, .horizontal)]!, known[Key(view, .vertical)]!)
            view.placed = CGRect(
                x: x.start ?? 0, y: y.start ?? 0, width: max(0, x.size ?? 0), height: max(0, y.size ?? 0))
        }
        if let parent = parent as? UIScrollView {
            // The constraints of what is inside may say how large all of it is.
            let (width, height) = (
                known[Key(parent, .horizontal, .content)]?.size, known[Key(parent, .vertical, .content)]?.size
            )
            if width != nil || height != nil {
                parent.contentSize = CGSize(
                    width: width ?? parent.contentSize.width, height: height ?? parent.contentSize.height)
            }
        }
    }
    /// How large a view has to be for what is in it.
    static func size(of parent: UIView, width: CGFloat?) -> CGSize {
        let free = parent.subviews.filter { !$0.translatesAutoresizingMaskIntoConstraints }
        let known = solve(free, in: parent, width: width, height: nil)
        return CGSize(
            width: known[Key(parent, .horizontal)]?.size ?? -1, height: known[Key(parent, .vertical)]?.size ?? -1)
    }

    /// Both directions together, because a width can follow from a height.
    private static func solve(_ free: [UIView], in parent: UIView, width: CGFloat?, height: CGFloat?) -> [Key: Known] {
        var known: [Key: Known] = [:]
        for (axis, length) in [(NSLayoutConstraint.Axis.horizontal, width), (.vertical, height)] {
            known[Key(parent, axis)] = Known(facts: [(0, 0)], size: length)
            if let parent = parent as? UIScrollView {
                let offset = axis == .horizontal ? parent.contentOffset.x : parent.contentOffset.y
                known[Key(parent, axis, .frame)] = Known(facts: [(0, offset)], size: length)
                known[Key(parent, axis, .content)] = Known(facts: [(0, 0)])
            }
        }
        for view in parent.subviews where view.translatesAutoresizingMaskIntoConstraints {
            known[Key(view, .horizontal)] = Known(facts: [(0, view.placed.minX)], size: view.placed.width)
            known[Key(view, .vertical)] = Known(facts: [(0, view.placed.minY)], size: view.placed.height)
        }
        for view in free {
            for axis in [NSLayoutConstraint.Axis.horizontal, .vertical] { known[Key(view, axis)] = Known() }
        }

        var all: [NSLayoutConstraint] = []
        // A scroll view's own ones may compare its content with what it shows.
        let own = parent is UIScrollView ? parent.links.filter { $0.firstPart != .whole } : []
        for c in free.flatMap(\.links) + own where !all.contains(where: { $0 === c }) { all.append(c) }
        // Guides are as far from the edges of their view as its insets say.
        for c in all {
            for (view, part) in [(c.firstItem, c.firstPart), (c.secondItem, c.secondPart)] {
                guard let view, part != .whole, part != .frame, part != .content,
                    known[Key(view, .vertical, part)] == nil
                else { continue }
                let insets = part == .margins ? view.layoutMargins : view.safeAreaInsets
                var edges = [
                    (NSLayoutConstraint.Attribute.left, insets.left), (.right, -insets.right), (.top, insets.top),
                    (.bottom, -insets.bottom),
                ]
                if case .bar(let isLeft, let width) = part {
                    edges.remove(at: isLeft ? 1 : 0)
                    all.append(UILayoutGuide(view, part).widthAnchor.constraint(equalToConstant: width))
                }
                for (attribute, distance) in edges {
                    known[Key(view, attribute.axis, part)] = Known()
                    all.append(
                        NSLayoutConstraint(
                            item: UILayoutGuide(view, part), attribute: attribute, relatedBy: .equal,
                            toItem: view === parent && view is UIScrollView ? UILayoutGuide(view, .frame) : view,
                            attribute: attribute, multiplier: 1, constant: distance))
                }
            }
        }
        // Sorting must keep the order of equals.
        all = all.enumerated().sorted {
            ($1.element.priority.rawValue, $0.offset) < ($0.element.priority.rawValue, $1.offset)
        }.map(\.element)
        /// What one side of a constraint is about, or nil if there is none.
        func key(_ c: NSLayoutConstraint, isFirst: Bool) -> Key? {
            guard let item = isFirst ? c.firstItem : c.secondItem else { return nil }
            let attribute = isFirst ? c.firstAttribute : c.secondAttribute
            var part = isFirst ? c.firstPart : c.secondPart
            // The edges of a scroll view are those of its content for what is in it, but its size is its own.
            if part == .whole, item === parent, parent is UIScrollView, attribute.share != nil { part = .content }
            return Key(item, attribute.axis, part)
        }
        func value(_ c: NSLayoutConstraint, isFirst: Bool) -> CGFloat? {
            key(c, isFirst: isFirst).flatMap {
                known[$0]?.value((isFirst ? c.firstAttribute : c.secondAttribute).share)
            }
        }
        /// Returns whether that is news.
        func learn(_ c: NSLayoutConstraint, isFirst: Bool, _ value: CGFloat) -> Bool {
            key(c, isFirst: isFirst).flatMap {
                known[$0]?.learn((isFirst ? c.firstAttribute : c.secondAttribute).share, value)
            } ?? false
        }
        func spread() {
            var isNew = true
            while isNew {
                isNew = false
                for c in all where c.relation == .equal {
                    if c.secondItem == nil {
                        if learn(c, isFirst: true, c.constant) { isNew = true }
                    } else if let other = value(c, isFirst: false) {
                        if learn(c, isFirst: true, other * c.multiplier + c.constant) { isNew = true }
                    } else if c.multiplier != 0, let own = value(c, isFirst: true) {
                        if learn(c, isFirst: false, (own - c.constant) / c.multiplier) { isNew = true }
                    }
                }
            }
        }
        spread()
        for axis in [NSLayoutConstraint.Axis.horizontal, .vertical] {
            for view in free where known[Key(view, axis)]!.size == nil {
                // How many lines a text needs follows from its width.
                let own = view.fitting(width: axis == .vertical ? known[Key(view, .horizontal)]!.size : nil)
                var size = max(0, axis == .horizontal ? own.width : own.height)
                for c in all where c.relation != .equal && c.firstItem === view {
                    guard c.firstAttribute.axis == axis else { continue }
                    var limit = c.constant
                    if c.secondItem != nil {
                        guard let other = value(c, isFirst: false) else { continue }
                        limit += other * c.multiplier
                    }
                    if c.firstAttribute.share == nil {
                        size = c.relation == .lessThanOrEqual ? min(size, limit) : max(size, limit)
                    } else if c.firstAttribute.share == 1, c.relation == .lessThanOrEqual,
                        let start = known[Key(view, axis)]!.value(0)
                    {
                        // The end may not go further than this.
                        size = min(size, max(0, limit - start))
                    }
                }
                if axis == .horizontal, size < own.width, let label = view as? UILabel, label.numberOfLines != 1 {
                    // A label is as wide as its longest line after wrapping.
                    size = min(size, label.sizeThatFits(CGSize(width: size, height: .greatestFiniteMagnitude)).width)
                }
                _ = known[Key(view, axis)]!.learn(nil, size)
                spread()
            }
        }
        return known
    }
}
