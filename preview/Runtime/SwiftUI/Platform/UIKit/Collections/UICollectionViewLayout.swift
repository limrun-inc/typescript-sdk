/// Where one cell or another view of a collection is, and how it looks there.
@MainActor @preconcurrency open class UICollectionViewLayoutAttributes: NSObject, @preconcurrency NSCopying {
    public required override init() { super.init() }
    public convenience init(forCellWith path: IndexPath) {
        self.init()
        indexPath = path
    }
    public convenience init(forSupplementaryViewOfKind kind: String, with path: IndexPath) {
        self.init()
        (indexPath, representedElementKind, representedElementCategory) = (path, kind, .supplementaryView)
    }
    public convenience init(forDecorationViewOfKind kind: String, with path: IndexPath) {
        self.init()
        (indexPath, representedElementKind, representedElementCategory) = (path, kind, .decorationView)
    }
    open var indexPath = IndexPath(item: 0, section: 0)
    open private(set) var representedElementKind: String?
    open private(set) var representedElementCategory = UICollectionView.ElementCategory.cell

    open var center = CGPoint.zero, size = CGSize.zero
    /// Around the view as it is shown, so with its transform.
    open var frame: CGRect {
        get {
            CGRect(x: center.x - size.width / 2, y: center.y - size.height / 2, width: size.width, height: size.height)
                .around(center, transform)
        }
        set { (center, size) = (CGPoint(x: newValue.midX, y: newValue.midY), newValue.size) }
    }
    open var bounds: CGRect {
        get { CGRect(origin: .zero, size: size) }
        set { size = newValue.size }
    }
    open var transform = CGAffineTransform.identity
    open var transform3D: CATransform3D {
        get { CATransform3DMakeAffineTransform(transform) }
        set { transform = CATransform3DGetAffineTransform(newValue) }
    }
    open var alpha: CGFloat = 1, zIndex = 0, isHidden = false

    open func copy(with zone: NSZone? = nil) -> Any {
        let new = type(of: self).init()
        (new.indexPath, new.representedElementKind) = (indexPath, representedElementKind)
        new.representedElementCategory = representedElementCategory
        (new.center, new.size, new.transform) = (center, size, transform)
        (new.alpha, new.zIndex, new.isHidden) = (alpha, zIndex, isHidden)
        return new
    }
    /// Names a view among all of the collection.
    var key: ElementKey { ElementKey(kind: representedElementKind, path: indexPath) }
}
extension CGRect {
    /// Moves each side to the nearest pixel, so that neighbors still meet.
    func onPixels(of scale: CGFloat) -> CGRect {
        func near(_ x: CGFloat) -> CGFloat { (x * scale).rounded() / scale }
        let (x, y) = (near(minX), near(minY))
        return CGRect(x: x, y: y, width: near(maxX) - x, height: near(maxY) - y)
    }
}
struct ElementKey: Hashable { var kind: String?, path: IndexPath }
extension CGRect {
    fileprivate func around(_ c: CGPoint, _ t: CGAffineTransform) -> CGRect {
        guard !t.isIdentity else { return self }
        return offsetBy(dx: -c.x, dy: -c.y).applying(t).offsetBy(dx: c.x, dy: c.y)
    }
}

@MainActor @preconcurrency open class UICollectionViewLayoutInvalidationContext: NSObject {
    public required override init() { super.init() }
    open var invalidateEverything: Bool { true }
    open var invalidateDataSourceCounts: Bool { false }
    open var contentOffsetAdjustment = CGPoint.zero, contentSizeAdjustment = CGSize.zero
    open func invalidateItems(at paths: [IndexPath]) {}
}

/// Says where everything in a collection is. Specified in Specs/Platform/UIKitCollections.md.
@MainActor @preconcurrency open class UICollectionViewLayout: NSObject {
    public override init() { super.init() }
    public required init?(coder: NSCoder) { super.init() }

    open internal(set) weak var collectionView: UICollectionView?
    open class var layoutAttributesClass: AnyClass { UICollectionViewLayoutAttributes.self }
    open class var invalidationContextClass: AnyClass { UICollectionViewLayoutInvalidationContext.self }

    open func prepare() {}
    open var collectionViewContentSize: CGSize { .zero }
    open func layoutAttributesForElements(in rect: CGRect) -> [UICollectionViewLayoutAttributes]? { nil }
    open func layoutAttributesForItem(at path: IndexPath) -> UICollectionViewLayoutAttributes? { nil }
    open func layoutAttributesForSupplementaryView(
        ofKind kind: String, at path: IndexPath
    ) -> UICollectionViewLayoutAttributes? { nil }
    open func layoutAttributesForDecorationView(
        ofKind kind: String, at path: IndexPath
    ) -> UICollectionViewLayoutAttributes? { nil }

    open func invalidateLayout() {
        let kind = type(of: self).invalidationContextClass as? UICollectionViewLayoutInvalidationContext.Type
        invalidateLayout(with: (kind ?? UICollectionViewLayoutInvalidationContext.self).init())
    }
    open func invalidateLayout(with context: UICollectionViewLayoutInvalidationContext) {
        collectionView?.layoutChanged()
    }
    open func shouldInvalidateLayout(forBoundsChange new: CGRect) -> Bool { false }
    open func invalidationContext(forBoundsChange new: CGRect) -> UICollectionViewLayoutInvalidationContext {
        let kind = type(of: self).invalidationContextClass as? UICollectionViewLayoutInvalidationContext.Type
        return (kind ?? UICollectionViewLayoutInvalidationContext.self).init()
    }
    open func targetContentOffset(
        forProposedContentOffset proposed: CGPoint, withScrollingVelocity velocity: CGPoint
    ) -> CGPoint { targetContentOffset(forProposedContentOffset: proposed) }
    open func targetContentOffset(forProposedContentOffset proposed: CGPoint) -> CGPoint { proposed }
    open func shouldInvalidateLayout(
        forPreferredLayoutAttributes preferred: UICollectionViewLayoutAttributes,
        withOriginalAttributes original: UICollectionViewLayoutAttributes
    ) -> Bool { false }
    open func initialLayoutAttributesForAppearingItem(at path: IndexPath) -> UICollectionViewLayoutAttributes? { nil }
    open func finalLayoutAttributesForDisappearingItem(at path: IndexPath) -> UICollectionViewLayoutAttributes? { nil }

    var decorations: [String: UICollectionReusableView.Type] = [:]
    open func register(_ type: AnyClass?, forDecorationViewOfKind kind: String) {
        decorations[kind] = type as? UICollectionReusableView.Type
    }
}

/// A layout of UIKit, which knows all places once it is prepared.
@MainActor @preconcurrency open class _KnownLayout: UICollectionViewLayout {
    /// Cells and the views around them, by section.
    struct Part {
        var items: [UICollectionViewLayoutAttributes] = [], extras: [Extra] = []
        /// From its first point to its last.
        var frame = CGRect.zero
        /// The room for cells that scroll across, if they do.
        var across: Across?
    }
    struct Extra {
        var place: UICollectionViewLayoutAttributes
        /// Keeps the view on the screen while its section is there.
        var pin: NSRectAlignment?
    }
    struct Across {
        var frame: CGRect, width: CGFloat
        /// Where the groups start, and how scrolling comes to rest.
        var groups: [CGRect], behavior: UICollectionLayoutSectionOrthogonalScrollingBehavior
    }
    var parts: [Part] = [], whole = CGSize.zero
    /// The sizes that views asked for, where the layout leaves it to them.
    var measured: [ElementKey: CGSize] = [:]
    /// Which lengths of a view are its own to say.
    func leavesOpen(_ key: ElementKey) -> (width: Bool, height: Bool) { (false, false) }

    open override var collectionViewContentSize: CGSize { whole }
    open override func layoutAttributesForItem(at path: IndexPath) -> UICollectionViewLayoutAttributes? {
        parts.indices.contains(path.section) && parts[path.section].items.indices.contains(path.item)
            ? parts[path.section].items[path.item] : nil
    }
    open override func layoutAttributesForSupplementaryView(
        ofKind kind: String, at path: IndexPath
    ) -> UICollectionViewLayoutAttributes? {
        guard parts.indices.contains(path.section) else { return nil }
        let part = parts[path.section]
        return part.extras.first { $0.place.representedElementKind == kind && $0.place.indexPath == path }
            .map { pinned($0, part.frame) }
    }
    open override func layoutAttributesForElements(in rect: CGRect) -> [UICollectionViewLayoutAttributes]? {
        var all: [UICollectionViewLayoutAttributes] = []
        for part in parts where part.frame.maxY >= rect.minY && part.frame.minY <= rect.maxY || whole.width > rect.width
        {
            all += part.items.filter { part.across != nil || $0.frame.intersects(rect) }
            all += part.extras.map { pinned($0, part.frame) }.filter { $0.frame.intersects(rect) }
        }
        return all
    }
    var hasPins: Bool { parts.contains { $0.extras.contains { $0.pin != nil } } }
    private func pinned(_ extra: Extra, _ section: CGRect) -> UICollectionViewLayoutAttributes {
        guard let pin = extra.pin, let view = collectionView else { return extra.place }
        let (seen, own) = (view.bounds.inset(by: view.adjustedContentInset), extra.place.frame)
        var to = own
        switch pin {
        case .bottom: to.origin.y = max(section.minY, min(own.minY, seen.maxY - own.height))
        case .leading: to.origin.x = min(section.maxX - own.width, max(own.minX, seen.minX))
        default: to.origin.y = min(section.maxY - own.height, max(own.minY, seen.minY))
        }
        guard to != own else { return extra.place }
        let new = extra.place.copy() as! UICollectionViewLayoutAttributes
        new.frame = to
        return new
    }
    open override func shouldInvalidateLayout(forBoundsChange new: CGRect) -> Bool {
        new.size != collectionView?.bounds.size
    }
    /// Places on the pixels of an iPhone, as apps see them.
    func snap(_ r: CGRect) -> CGRect { r.onPixels(of: 3) }
}
