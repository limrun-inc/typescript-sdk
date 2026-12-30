public enum CoordinateSpace: Hashable { case global, local, named(AnyHashable) }

public protocol CoordinateSpaceProtocol { var coordinateSpace: CoordinateSpace { get } }

public struct GlobalCoordinateSpace: CoordinateSpaceProtocol {
    public init() {}
    public var coordinateSpace: CoordinateSpace { .global }
}

public struct LocalCoordinateSpace: CoordinateSpaceProtocol {
    public init() {}
    public var coordinateSpace: CoordinateSpace { .local }
}

public struct NamedCoordinateSpace: CoordinateSpaceProtocol {
    let n: AnyHashable
    public var coordinateSpace: CoordinateSpace { .named(n) }
}

extension CoordinateSpaceProtocol where Self == GlobalCoordinateSpace { public static var global: Self { .init() } }

extension CoordinateSpaceProtocol where Self == LocalCoordinateSpace { public static var local: Self { .init() } }

extension CoordinateSpaceProtocol where Self == NamedCoordinateSpace {
    public static func named(_ n: some Hashable) -> Self { .init(n: AnyHashable(n)) }
    public static var scrollView: Self { .init(n: "_scroll") }
    public static func scrollView(axis: Axis) -> Self { .init(n: "_scroll") }
}

final class SpaceElement: LayoutElement {
    let n: AnyHashable
    init(_ c: _BuildContext, _ n: AnyHashable, _ e: LayoutElement) {
        self.n = n
        super.init(c)
        adopt(e)
    }
    override func edge(_ top: Bool) -> EdgeKind { only(top) }
    override func compute(_ p: Proposal) -> CGSize { kids[0].measure(p) }
    override func arrange(_ p: Proposal) {
        let old = GeometryProxy.spaces[n]
        GeometryProxy.spaces[n] = GeometryProxy.scrolled(frame, by: GeometryProxy.scrollers)
        kids[0].layout(frame, p)
        GeometryProxy.spaces[n] = old
    }
}
