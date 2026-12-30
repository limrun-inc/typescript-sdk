/// Fills lines with cells, one after the other.
@MainActor @preconcurrency open class UICollectionViewFlowLayout: _KnownLayout {
    public nonisolated static let automaticSize = CGSize(
        width: CGFloat.greatestFiniteMagnitude, height: .greatestFiniteMagnitude)
    open var minimumLineSpacing: CGFloat = 10 { didSet { invalidateLayout() } }
    open var minimumInteritemSpacing: CGFloat = 10 { didSet { invalidateLayout() } }
    open var itemSize = CGSize(width: 50, height: 50) { didSet { invalidateLayout() } }
    open var estimatedItemSize = CGSize.zero { didSet { invalidateLayout() } }
    open var scrollDirection = UICollectionView.ScrollDirection.vertical { didSet { invalidateLayout() } }
    open var headerReferenceSize = CGSize.zero { didSet { invalidateLayout() } }
    open var footerReferenceSize = CGSize.zero { didSet { invalidateLayout() } }
    open var sectionInset = UIEdgeInsets.zero { didSet { invalidateLayout() } }
    open var sectionHeadersPinToVisibleBounds = false { didSet { invalidateLayout() } }
    open var sectionFootersPinToVisibleBounds = false { didSet { invalidateLayout() } }

    private var cellsSaySize: Bool { estimatedItemSize != .zero }
    override func leavesOpen(_ key: ElementKey) -> (width: Bool, height: Bool) {
        key.kind == nil ? (cellsSaySize, cellsSaySize) : (false, false)
    }

    /// Along the lines and across them, whichever way the layout scrolls.
    private struct Lengths {
        var along: CGFloat, across: CGFloat
        init(_ size: CGSize, _ isDown: Bool) {
            (along, across) = isDown ? (size.width, size.height) : (size.height, size.width)
        }
    }
    open override func prepare() {
        super.prepare()
        parts = []
        guard let view = collectionView, view.bounds.width > 0 else { return }
        let isDown = scrollDirection == .vertical
        let around = view.adjustedContentInset
        let room = CGSize(
            width: view.bounds.width - around.left - around.right,
            height: view.bounds.height - around.top - around.bottom)
        let along = Lengths(room, isDown).along
        func rect(_ a: CGFloat, _ b: CGFloat, _ size: Lengths) -> CGRect {
            isDown
                ? CGRect(x: a, y: b, width: size.along, height: size.across)
                : CGRect(x: b, y: a, width: size.across, height: size.along)
        }
        let delegate = view.delegate as? any UICollectionViewDelegateFlowLayout
        var end: CGFloat = 0
        for s in 0..<view.numberOfSections {
            var part = Part()
            let start = end
            let i = delegate?.collectionView(view, layout: self, insetForSectionAt: s) ?? sectionInset
            let (before, after, top, bottom) =
                isDown ? (i.left, i.right, i.top, i.bottom) : (i.top, i.bottom, i.left, i.right)
            let gap =
                delegate?.collectionView(view, layout: self, minimumLineSpacingForSectionAt: s) ?? minimumLineSpacing
            let space =
                delegate?.collectionView(view, layout: self, minimumInteritemSpacingForSectionAt: s)
                ?? minimumInteritemSpacing
            func edge(_ kind: String, _ size: CGSize, _ isPinned: Bool, _ pin: NSRectAlignment) {
                let across = Lengths(size, isDown).across
                guard across > 0 else { return }
                let place = UICollectionViewLayoutAttributes(
                    forSupplementaryViewOfKind: kind, with: IndexPath(item: 0, section: s))
                place.frame = snap(
                    rect(
                        0, end,
                        Lengths(
                            isDown ? CGSize(width: along, height: across) : CGSize(width: across, height: along), isDown
                        )))
                place.zIndex = 10
                part.extras.append(Extra(place: place, pin: isPinned ? (isDown ? pin : .leading) : nil))
                end += across
            }
            edge(
                UICollectionView.elementKindSectionHeader,
                delegate?.collectionView(view, layout: self, referenceSizeForHeaderInSection: s) ?? headerReferenceSize,
                sectionHeadersPinToVisibleBounds, .top)
            end += top

            let full = along - before - after
            var isEqual = true
            let sizes = (0..<view.numberOfItems(inSection: s)).map { item in
                let path = IndexPath(item: item, section: s)
                var size = delegate?.collectionView(view, layout: self, sizeForItemAt: path) ?? itemSize
                if cellsSaySize {
                    let guess = estimatedItemSize == Self.automaticSize ? size : estimatedItemSize
                    size = measured[ElementKey(kind: nil, path: path)] ?? guess
                }
                if size != itemSize { isEqual = false }
                return Lengths(size, isDown)
            }
            // Cells that are all as large as `itemSize` stand in columns, so the last line has the gaps of the others.
            let fit = max(1, Int((full + space + 0.01) / (Lengths(itemSize, isDown).along + space)))
            var first = 0
            while first < sizes.count {
                var last = first
                var used = sizes[first].along
                while last + 1 < sizes.count, used + space + sizes[last + 1].along <= full + 0.01 {
                    last += 1
                    used += space + sizes[last].along
                }
                let line = sizes[first...last]
                let high = line.map(\.across).max() ?? 0
                let own = line.reduce(0) { $0 + $1.along }
                var between = space
                var x: CGFloat = 0
                if isEqual {
                    if fit > 1 {
                        between = (full - CGFloat(fit) * itemLength(isDown)) / CGFloat(fit - 1)
                    } else {
                        x = (full - own) / 2
                    }
                } else if last < sizes.count - 1 {
                    if line.count > 1 { between = (full - own) / CGFloat(line.count - 1) } else { x = (full - own) / 2 }
                }
                for item in first...last {
                    let size = sizes[item]
                    let place = UICollectionViewLayoutAttributes(forCellWith: IndexPath(item: item, section: s))
                    place.frame = snap(rect(before + x, end + (high - size.across) / 2, size))
                    part.items.append(place)
                    x += size.along + between
                }
                end += high + (last < sizes.count - 1 ? gap : 0)
                first = last + 1
            }
            end += bottom
            edge(
                UICollectionView.elementKindSectionFooter,
                delegate?.collectionView(view, layout: self, referenceSizeForFooterInSection: s) ?? footerReferenceSize,
                sectionFootersPinToVisibleBounds, .bottom)
            part.frame = rect(
                0, start,
                Lengths(
                    isDown ? CGSize(width: along, height: end - start) : CGSize(width: end - start, height: along),
                    isDown))
            parts.append(part)
        }
        whole = isDown ? CGSize(width: along, height: end) : CGSize(width: end, height: along)
    }
    private func itemLength(_ isDown: Bool) -> CGFloat { Lengths(itemSize, isDown).along }
}

@MainActor @preconcurrency public protocol UICollectionViewDelegateFlowLayout: UICollectionViewDelegate {
    func collectionView(
        _ collectionView: UICollectionView, layout: UICollectionViewLayout, sizeForItemAt indexPath: IndexPath
    ) -> CGSize
    func collectionView(
        _ collectionView: UICollectionView, layout: UICollectionViewLayout, insetForSectionAt section: Int
    ) -> UIEdgeInsets
    func collectionView(
        _ collectionView: UICollectionView, layout: UICollectionViewLayout, minimumLineSpacingForSectionAt section: Int
    ) -> CGFloat
    func collectionView(
        _ collectionView: UICollectionView, layout: UICollectionViewLayout,
        minimumInteritemSpacingForSectionAt section: Int
    ) -> CGFloat
    func collectionView(
        _ collectionView: UICollectionView, layout: UICollectionViewLayout, referenceSizeForHeaderInSection section: Int
    ) -> CGSize
    func collectionView(
        _ collectionView: UICollectionView, layout: UICollectionViewLayout, referenceSizeForFooterInSection section: Int
    ) -> CGSize
}
extension UICollectionViewDelegateFlowLayout {
    private func flow(_ layout: UICollectionViewLayout) -> UICollectionViewFlowLayout {
        layout as? UICollectionViewFlowLayout ?? UICollectionViewFlowLayout()
    }
    public func collectionView(
        _ collectionView: UICollectionView, layout: UICollectionViewLayout, sizeForItemAt indexPath: IndexPath
    ) -> CGSize { flow(layout).itemSize }
    public func collectionView(
        _ collectionView: UICollectionView, layout: UICollectionViewLayout, insetForSectionAt section: Int
    ) -> UIEdgeInsets { flow(layout).sectionInset }
    public func collectionView(
        _ collectionView: UICollectionView, layout: UICollectionViewLayout, minimumLineSpacingForSectionAt section: Int
    ) -> CGFloat { flow(layout).minimumLineSpacing }
    public func collectionView(
        _ collectionView: UICollectionView, layout: UICollectionViewLayout,
        minimumInteritemSpacingForSectionAt section: Int
    ) -> CGFloat { flow(layout).minimumInteritemSpacing }
    public func collectionView(
        _ collectionView: UICollectionView, layout: UICollectionViewLayout, referenceSizeForHeaderInSection section: Int
    ) -> CGSize { flow(layout).headerReferenceSize }
    public func collectionView(
        _ collectionView: UICollectionView, layout: UICollectionViewLayout, referenceSizeForFooterInSection section: Int
    ) -> CGSize { flow(layout).footerReferenceSize }
}
