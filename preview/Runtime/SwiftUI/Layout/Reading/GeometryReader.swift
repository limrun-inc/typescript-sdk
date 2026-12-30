public struct GeometryProxy {
    let rect: CGRect, insets: EdgeInsets
    /// Named spaces around the element being laid out; a reader keeps the ones around itself.
    nonisolated(unsafe) static var spaces: [AnyHashable: CGRect] = [:]
    private let mine = GeometryProxy.spaces
    /// The scroll views around the element being laid out, from the outside in.
    nonisolated(unsafe) static var scrollers: [ScrollBox] = []
    private let around = GeometryProxy.scrollers
    var scroller: ScrollBox? { around.last }
    init(rect: CGRect, insets: EdgeInsets) {
        self.rect = rect
        self.insets = insets
    }
    /// A rectangle as layout has it, moved by how far everything around it is scrolled.
    static func scrolled(_ r: CGRect, by scrollers: [ScrollBox]) -> CGRect {
        scrollers.reduce(r) { $0.offsetBy(dx: -$1.across, dy: -$1.offset) }
    }
    public var size: CGSize { rect.size }
    public var safeAreaInsets: EdgeInsets { insets }
    /// Areas that the device keeps for itself, such as a fold. The phone here has none.
    public func reservedRegions(kind: ReservedRegion.Kind) -> [ReservedRegion] { [] }
    public struct ReservedRegion: Sendable {
        public enum Kind: Sendable { case division }
        public let frame: CGRect
    }
    public func frame(in s: CoordinateSpace) -> CGRect {
        if s == .local { return CGRect(origin: .zero, size: rect.size) }
        // From now on, this has to be worked out again as they scroll.
        for scroller in around { scroller.tracked = true }
        let now = Self.scrolled(rect, by: around)
        if case .named(let n) = s, let space = mine[n] { return now.offsetBy(dx: -space.minX, dy: -space.minY) }
        return now
    }
    public func frame(in s: some CoordinateSpaceProtocol) -> CGRect { frame(in: s.coordinateSpace) }
    public subscript<T>(a: Anchor<T>) -> T {
        let v = a.read()
        if let r = v as? CGRect, let x = r.offsetBy(dx: -rect.minX, dy: -rect.minY) as? T { return x }
        if let p = v as? CGPoint, let x = CGPoint(x: p.x - rect.minX, y: p.y - rect.minY) as? T { return x }
        return v
    }
}

final class GeometryElement: LayoutElement {
    let ctx: _BuildContext, f: (GeometryProxy, _BuildContext) -> [LayoutElement]
    init(_ c: _BuildContext, _ f: @escaping (GeometryProxy, _BuildContext) -> [LayoutElement]) {
        ctx = c
        self.f = f
        super.init(c)
    }
    override func passedH(_ a: HorizontalAlignment, _ s: CGSize) -> CGFloat? { nil }
    override func passedV(_ a: VerticalAlignment, _ s: CGSize) -> CGFloat? { nil }
    override func compute(_ p: Proposal) -> CGSize { CGSize(width: p.width ?? 10, height: p.height ?? 10) }
    override func arrange(_ p: Proposal) {
        let s = SafeArea.current.rect
        let (all, insets) = (SafeArea.current.container, SafeArea.current.insets)
        let r = frame
        func over(_ v: CGFloat) -> CGFloat { max(0, v) }
        let i = EdgeInsets(
            top: r.minY <= all.minY + 0.5 ? over(s.minY - r.minY) : r.minY <= s.minY + 0.5 ? insets.top : 0,
            leading: r.minX <= all.minX + 0.5 ? over(s.minX - r.minX) : r.minX <= s.minX + 0.5 ? insets.leading : 0,
            bottom: r.maxY >= all.maxY - 0.5 ? over(r.maxY - s.maxY) : r.maxY >= s.maxY - 0.5 ? insets.bottom : 0,
            trailing: r.maxX >= all.maxX - 0.5 ? over(r.maxX - s.maxX) : r.maxX >= s.maxX - 0.5 ? insets.trailing : 0)
        kids = f(GeometryProxy(rect: frame, insets: i), ctx)
        for k in kids {
            let z = k.measure(Proposal(frame.size))
            place(k, z, in: frame, .topLeading, Proposal(frame.size))
        }
    }
}

public struct GeometryReader<Content: View>: _Primitive {
    let c: (GeometryProxy) -> Content
    public init(@ViewBuilder content: @escaping (GeometryProxy) -> Content) { c = content }
    public func _build(_ x: _BuildContext) -> [LayoutElement] {
        let c = c
        return [GeometryElement(x) { p, x in x.build(c(p)) }]
    }
}
