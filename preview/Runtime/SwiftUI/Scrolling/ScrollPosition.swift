/// Where a scroll view is or should go. It names a view, an edge or a point, or nothing after someone scrolled.
public struct ScrollPosition: Equatable {
    private(set) var id: AnyHashable?, anchor: UnitPoint?
    public private(set) var edge: Edge?, x: CGFloat?, y: CGFloat?
    public private(set) var isPositionedByUser = false

    public init(idType: (some Hashable).Type = Never.self) {}
    public init(id: some Hashable, anchor: UnitPoint? = nil) { scrollTo(id: id, anchor: anchor) }
    public init(idType: (some Hashable).Type = Never.self, edge: Edge) { self.edge = edge }
    public init(idType: (some Hashable).Type = Never.self, point: CGPoint) { (x, y) = (point.x, point.y) }
    public init(idType: (some Hashable).Type = Never.self, x: CGFloat, y: CGFloat) { (self.x, self.y) = (x, y) }
    public init(idType: (some Hashable).Type = Never.self, x: CGFloat) { self.x = x }
    public init(idType: (some Hashable).Type = Never.self, y: CGFloat) { self.y = y }
    init(shown id: AnyHashable) { self.id = id }
    static var user: Self {
        var position = Self()
        position.isPositionedByUser = true
        return position
    }

    public var point: CGPoint? {
        guard let x, let y else { return nil }
        return CGPoint(x: x, y: y)
    }
    public var viewID: AnyHashable? { id }
    public func viewID<T: Hashable>(type: T.Type) -> T? { id?.base as? T }

    public mutating func scrollTo(id: some Hashable, anchor: UnitPoint? = nil) {
        self = Self()
        (self.id, self.anchor) = (AnyHashable(id), anchor)
    }
    public mutating func scrollTo(edge: Edge) { self = Self(edge: edge) }
    public mutating func scrollTo(point: CGPoint) { self = Self(point: point) }
    public mutating func scrollTo(x: CGFloat, y: CGFloat) { self = Self(x: x, y: y) }
    public mutating func scrollTo(x: CGFloat) { self = Self(x: x) }
    public mutating func scrollTo(y: CGFloat) { self = Self(y: y) }
}

extension View {
    public func scrollPosition(_ position: Binding<ScrollPosition>, anchor: UnitPoint? = nil) -> some View {
        wrap { c, e in
            let last = c.slot(0, ScrollPosition())
            let now = position.wrappedValue
            guard let scroller = findScroll(e) else { return e }
            if now != last.v { scroller.wanted = now }
            last.v = now
            scroller.follow = (
                anchor,
                { new in
                    guard new.id != last.v.id || new.isPositionedByUser != last.v.isPositionedByUser else { return }
                    last.v = new
                    position.wrappedValue = new
                }
            )
            return e
        }
    }

    public func scrollPosition<ID: Hashable>(id: Binding<ID?>, anchor: UnitPoint? = nil) -> some View {
        scrollPosition(
            Binding(
                get: { id.wrappedValue.map { ScrollPosition(id: $0) } ?? ScrollPosition() },
                set: { if let new = $0.viewID(type: ID.self) { id.wrappedValue = new } }), anchor: anchor)
    }

    /// Makes the views in a layout the ones that a scroll view stops at and says it shows.
    public func scrollTargetLayout(isEnabled: Bool = true) -> some View { trait { $0.scrollTargets = isEnabled } }

    public func scrollTarget(isEnabled: Bool = true) -> some View { trait { $0.isScrollTarget = isEnabled } }
}
