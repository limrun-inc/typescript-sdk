@MainActor @preconcurrency open class UICollectionViewCompositionalLayoutConfiguration: NSObject {
    open var scrollDirection = UICollectionView.ScrollDirection.vertical, interSectionSpacing: CGFloat = 0
    open var contentInsetsReference = UIContentInsetsReference.automatic
    public override init() { super.init() }
}
public typealias UICollectionViewCompositionalLayoutSectionProvider = (
    Int, any NSCollectionLayoutEnvironment
) -> NSCollectionLayoutSection?

/// Builds sections of groups, and groups of items and other groups.
@MainActor @preconcurrency open class UICollectionViewCompositionalLayout: _KnownLayout {
    private let provider: UICollectionViewCompositionalLayoutSectionProvider
    open var configuration: UICollectionViewCompositionalLayoutConfiguration { didSet { invalidateLayout() } }
    public init(
        sectionProvider: @escaping UICollectionViewCompositionalLayoutSectionProvider,
        configuration: UICollectionViewCompositionalLayoutConfiguration
    ) {
        (provider, self.configuration) = (sectionProvider, configuration)
        super.init()
    }
    public convenience init(sectionProvider: @escaping UICollectionViewCompositionalLayoutSectionProvider) {
        self.init(sectionProvider: sectionProvider, configuration: UICollectionViewCompositionalLayoutConfiguration())
    }
    public convenience init(section: NSCollectionLayoutSection) { self.init(sectionProvider: { _, _ in section }) }
    public convenience init(
        section: NSCollectionLayoutSection, configuration: UICollectionViewCompositionalLayoutConfiguration
    ) { self.init(sectionProvider: { _, _ in section }, configuration: configuration) }
    public required init?(coder: NSCoder) { nil }
    open class func list(using configuration: UICollectionLayoutListConfiguration)
        -> UICollectionViewCompositionalLayout
    {
        UICollectionViewCompositionalLayout { _, room in .list(using: configuration, layoutEnvironment: room) }
    }

    private(set) var sections: [NSCollectionLayoutSection] = []
    private var open: [ElementKey: (width: Bool, height: Bool)] = [:]
    override func leavesOpen(_ key: ElementKey) -> (width: Bool, height: Bool) { open[key] ?? (false, false) }

    private(set) var room = LayoutRoom(.zero, .current)
    private var isDown: Bool { configuration.scrollDirection == .vertical }

    open override func prepare() {
        super.prepare()
        (parts, sections, open) = ([], [], [:])
        guard let view = collectionView, view.bounds.width > 0 else { return }
        let around = view.adjustedContentInset
        let size = CGSize(
            width: view.bounds.width - around.left - around.right,
            height: view.bounds.height - around.top - around.bottom)
        room = LayoutRoom(size, view.traitCollection)
        let count = view.numberOfSections
        var end: CGFloat = 0
        for s in 0..<count {
            guard let section = provider(s, room) else { continue }
            if s > 0 { end += configuration.interSectionSpacing }
            sections.append(section)
            parts.append(solve(section, s, isLast: s == count - 1, items: view.numberOfItems(inSection: s), &end))
        }
        whole = isDown ? CGSize(width: size.width, height: end) : CGSize(width: end, height: size.height)
    }

    private func solve(
        _ section: NSCollectionLayoutSection, _ s: Int, isLast: Bool, items count: Int, _ end: inout CGFloat
    ) -> Part {
        var part = Part()
        let start = end
        let i = section.contentInsets
        let all = room.contentSize
        let inner = CGSize(width: all.width - i.leading - i.trailing, height: all.height - i.top - i.bottom)
        let space = section.list?.space(isFirst: s == 0, isLast: isLast) ?? (top: 0, bottom: 0)
        end += space.top

        func edges(_ isStart: Bool) {
            for item in section.boundarySupplementaryItems {
                let atStart =
                    isDown
                    ? [.top, .topLeading, .topTrailing].contains(item.alignment)
                    : [.leading, .topLeading, .bottomLeading].contains(item.alignment)
                guard atStart == isStart else { continue }
                let key = ElementKey(kind: item.elementKind, path: IndexPath(item: 0, section: s))
                let (left, wide) =
                    section.supplementariesFollowContentInsets ? (i.leading, inner.width) : (0, all.width)
                let size = size(of: item, key, in: CGSize(width: wide, height: inner.height))
                let isRight = [.trailing, .topTrailing, .bottomTrailing].contains(item.alignment)
                let isLeft = [.leading, .topLeading, .bottomLeading].contains(item.alignment)
                let across = isLeft ? 0 : isRight ? wide - size.width : (wide - size.width) / 2
                let place = UICollectionViewLayoutAttributes(
                    forSupplementaryViewOfKind: item.elementKind, with: key.path)
                place.frame = snap(
                    isDown
                        ? CGRect(x: left + across, y: end, width: size.width, height: size.height)
                        : CGRect(x: end, y: i.top, width: size.width, height: size.height)
                ).offsetBy(dx: item.offset.x, dy: item.offset.y)
                place.zIndex = item.zIndex
                let pin: NSRectAlignment? =
                    item.pinToVisibleBounds ? (isDown ? (isStart ? .top : .bottom) : .leading) : nil
                part.extras.append(Extra(place: place, pin: pin))
                if item.extendsBoundary { end += isDown ? size.height : size.width }
            }
        }
        edges(true)
        end += isDown ? i.top : i.leading

        let isAcross = isDown && section.orthogonalScrollingBehavior != .none
        var (next, x, high, groups) = (0, i.leading, 0 as CGFloat, [CGRect]())
        while next < count {
            let solved = fill(section.group, room: inner, s, next, count)
            guard !solved.leaves.isEmpty else { break }
            if next > 0 { if isAcross { x += section.interGroupSpacing } else { end += section.interGroupSpacing } }
            let origin = isDown ? CGPoint(x: x, y: end) : CGPoint(x: end, y: i.top)
            for leaf in solved.leaves {
                let path = IndexPath(item: leaf.index, section: s)
                let place = UICollectionViewLayoutAttributes(forCellWith: path)
                place.frame = snap(leaf.frame.offsetBy(dx: origin.x, dy: origin.y))
                place.zIndex = leaf.z
                part.items.append(place)
                for item in leaf.item?.supplementaryItems ?? [] {
                    let key = ElementKey(kind: item.elementKind, path: path)
                    let own = size(of: item, key, in: place.size)
                    let (a, b) = (item.containerAnchor, item.itemAnchor ?? item.containerAnchor)
                    let (at, from, shift) = (a.point(place.size), b.point(own), a.shift(own))
                    let more = item.itemAnchor?.shift(own) ?? .zero
                    let beside = UICollectionViewLayoutAttributes(
                        forSupplementaryViewOfKind: item.elementKind, with: path)
                    beside.frame = CGRect(
                        x: place.frame.minX + at.x - from.x + shift.x + more.x,
                        y: place.frame.minY + at.y - from.y + shift.y + more.y, width: own.width, height: own.height)
                    beside.zIndex = item.zIndex
                    part.extras.append(Extra(place: beside))
                }
            }
            next += solved.leaves.count
            groups.append(CGRect(origin: origin, size: solved.size))
            if isAcross {
                x += solved.size.width
                high = max(high, solved.size.height)
            } else {
                end += isDown ? solved.size.height : solved.size.width
            }
        }
        if isAcross {
            part.across = Across(
                frame: snap(CGRect(x: 0, y: end, width: all.width, height: high)), width: x + i.trailing,
                groups: groups,
                behavior: section.orthogonalScrollingBehavior)
            end += high
        }
        end += isDown ? i.bottom : i.trailing
        edges(false)
        part.frame =
            isDown
            ? CGRect(x: 0, y: start, width: all.width, height: end - start)
            : CGRect(x: start, y: 0, width: end - start, height: all.height)
        for item in section.decorationItems {
            let place = UICollectionViewLayoutAttributes(
                forDecorationViewOfKind: item.elementKind, with: IndexPath(item: 0, section: s))
            let i = item.contentInsets
            place.frame = part.frame.inset(
                by: UIEdgeInsets(top: i.top, left: i.leading, bottom: i.bottom, right: i.trailing))
            place.zIndex = item.zIndex - 1
            part.extras.append(Extra(place: place))
        }
        end += space.bottom
        return part
    }
    private func size(of item: NSCollectionLayoutItem, _ key: ElementKey, in room: CGSize) -> CGSize {
        var size = item.layoutSize.size(in: room)
        let (wide, high) = (item.layoutSize.widthDimension.isEstimated, item.layoutSize.heightDimension.isEstimated)
        if wide || high {
            open[key] = (wide, high)
            if let own = measured[key] {
                if wide { size.width = min(own.width, room.width) }
                if high { size.height = own.height }
            }
        }
        return size
    }

    // MARK: Groups

    private struct Leaf {
        var index: Int, frame: CGRect, item: NSCollectionLayoutItem?, z = 0
        func moved(_ x: CGFloat, _ y: CGFloat) -> Leaf {
            var new = self
            new.frame = frame.offsetBy(dx: x, dy: y)
            return new
        }
    }
    /// Puts items from `first` on into one item or group. `room` is what fractions are of.
    private func fill(
        _ node: NSCollectionLayoutItem, room: CGSize, _ s: Int, _ first: Int, _ count: Int,
        length: (CGFloat, isWidth: Bool)? = nil
    ) -> (size: CGSize, leaves: [Leaf]) {
        let i = node.contentInsets
        guard let group = node as? NSCollectionLayoutGroup else {
            var size = size(of: node, ElementKey(kind: nil, path: IndexPath(item: first, section: s)), in: room)
            if let length { if length.isWidth { size.width = length.0 } else { size.height = length.0 } }
            let frame = CGRect(
                x: i.leading, y: i.top, width: max(0, size.width - i.leading - i.trailing),
                height: max(0, size.height - i.top - i.bottom))
            return (size, [Leaf(index: first, frame: frame, item: node)])
        }
        var size = group.layoutSize.size(in: room)
        if let length { if length.isWidth { size.width = length.0 } else { size.height = length.0 } }
        let inner = CGSize(width: size.width - i.leading - i.trailing, height: size.height - i.top - i.bottom)
        let isAcross: Bool
        switch group.way {
        case .custom(let make):
            let places = make(LayoutRoom(inner, self.room.traitCollection)).prefix(count - first)
            return (
                size,
                places.enumerated().map { n, one in
                    Leaf(
                        index: first + n, frame: one.frame.offsetBy(dx: i.leading, dy: i.top), item: nil, z: one.zIndex)
                }
            )
        case .across: isAcross = true
        case .down: isAcross = false
        }
        let along = isAcross ? inner.width : inner.height
        let isOpen = (isAcross ? group.layoutSize.widthDimension : group.layoutSize.heightDimension).isEstimated
        let gap = group.interItemSpacing?.spacing ?? 0
        var share: (CGFloat, isWidth: Bool)?
        if let count = group.count, group.isShared, !isOpen {
            share = ((along - gap * CGFloat(count - 1)) / CGFloat(count), isAcross)
        }

        var all: [(leaves: [Leaf], length: CGFloat, before: CGFloat, side: CGFloat)] = []
        var (used, next, turn, high) = (0 as CGFloat, first, 0, 0 as CGFloat)
        let most = group.count ?? (isOpen ? group.subitems.count : .max)
        while next < count, turn < most, !group.subitems.isEmpty {
            let child = group.subitems[turn % group.subitems.count]
            let solved = fill(child, room: inner, s, next, count, length: share)
            let edge = child.edgeSpacing
            let (before, after, side, below) =
                isAcross
                ? (edge?.leading, edge?.trailing, edge?.top, edge?.bottom)
                : (edge?.top, edge?.bottom, edge?.leading, edge?.trailing)
            let own = isAcross ? solved.size.width : solved.size.height
            let length = own + (before?.spacing ?? 0) + (after?.spacing ?? 0)
            let start = turn == 0 ? 0 : used + gap
            if turn > 0, !isOpen, start + length > along + 0.1 { break }
            guard !solved.leaves.isEmpty else { break }
            all.append((solved.leaves, length, before?.spacing ?? 0, side?.spacing ?? 0))
            high = max(
                high, (isAcross ? solved.size.height : solved.size.width) + (side?.spacing ?? 0) + (below?.spacing ?? 0)
            )
            used = start + length
            next += solved.leaves.count
            turn += 1
        }
        var between = gap
        if group.interItemSpacing?.isFlexible == true, !isOpen, let one = all.first?.length {
            // A line that is not full has the gaps of one that is.
            let fit =
                next < count || all.count == 1
                ? CGFloat(all.count) : max(CGFloat(all.count), ((along + gap) / (one + gap)).rounded(.down))
            let left = next < count ? along - used + gap * (fit - 1) : along - fit * one
            if fit > 1 { between = max(gap, left / (fit - 1)) }
        }
        var (leaves, at) = ([Leaf](), 0 as CGFloat)
        for one in all {
            let (a, b) = (at + one.before, one.side)
            leaves += one.leaves.map { $0.moved(i.leading + (isAcross ? a : b), i.top + (isAcross ? b : a)) }
            at += one.length + between
        }
        // Lengths that were only guessed follow from what is inside.
        let isHighOpen = (isAcross ? group.layoutSize.heightDimension : group.layoutSize.widthDimension).isEstimated
        if isOpen {
            if isAcross { size.width = used + i.leading + i.trailing } else { size.height = used + i.top + i.bottom }
        }
        if isHighOpen {
            if isAcross { size.height = high + i.top + i.bottom } else { size.width = high + i.leading + i.trailing }
        }
        return (size, leaves)
    }
}
