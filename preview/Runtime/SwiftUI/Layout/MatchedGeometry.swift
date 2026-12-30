import Foundation

public struct MatchedGeometryProperties: OptionSet, Sendable {
    public let rawValue: Int
    public init(rawValue: Int) { self.rawValue = rawValue }
    public static let position = Self(rawValue: 1), size = Self(rawValue: 2), frame = Self(rawValue: 3)
}

extension View {
    public func matchedGeometryEffect<I: Hashable>(
        id: I, in ns: Namespace.ID, properties: MatchedGeometryProperties = .frame, anchor: UnitPoint = .center,
        isSource: Bool = true
    ) -> some View {
        wrap { c, e in
            MatchedElement(
                c, e, .init(namespace: ns, id: AnyHashable(id)), properties, anchor, isSource: isSource)
        }
    }
}

/// A view that takes the place of another one, or has the place of another one. See Specs/Interaction/MatchedGeometry.md.
final class MatchedElement: LayoutElement {
    struct Key: Hashable { let namespace: Namespace.ID, id: AnyHashable }
    private let key: Key, properties: MatchedGeometryProperties, anchor: UnitPoint, isSource: Bool
    private var own = Proposal.unspecified, scrollers: [ScrollBox] = []
    init(
        _ c: _BuildContext, _ e: LayoutElement, _ key: Key, _ properties: MatchedGeometryProperties,
        _ anchor: UnitPoint, isSource: Bool
    ) {
        (self.key, self.properties, self.anchor, self.isSource) = (key, properties, anchor, isSource)
        super.init(c)
        adopt(e)
    }
    override func edge(_ top: Bool) -> EdgeKind { only(top) }
    override func arrange(_ p: Proposal) {
        super.arrange(p)
        own = p
        scrollers = GeometryProxy.scrollers
        if isSource { Session.shared.matches[key] = GeometryProxy.scrolled(frame, by: scrollers) }
    }

    override func emit(_ d: LayerSpec, _ o: CGPoint) {
        if !isSource, let place = Session.shared.matches[key] { move(to: place) }
        let n = box(d, o)
        emitKids(n, frame.origin)
        n.arrives = { [unowned self] in look(at: Session.shared.lastMatches[key], o) }
        n.leaves = { [self] in look(at: Session.shared.matches[key], o) }
    }

    /// Lays the view out with the size and at the place of another one.
    private func move(to place: CGRect) {
        // How far what is around this view is scrolled.
        let scroll = GeometryProxy.scrolled(.zero, by: scrollers).origin
        let place = place.offsetBy(dx: -scroll.x, dy: -scroll.y)
        let to = properties.contains(.position) ? place : frame
        let p = properties.contains(.size) ? Proposal(place.size) : own
        let size = measure(p)
        layout(
            CGRect(
                x: to.minX + (to.width - size.width) * anchor.x, y: to.minY + (to.height - size.height) * anchor.y,
                width: size.width, height: size.height), p)
    }
    private func look(at place: CGRect?, _ o: CGPoint) -> LayerSpec? {
        guard let place else { return nil }
        let (rest, matches) = ((frame, own), Session.shared.matches)
        move(to: place)
        let holder = LayerSpec(0)
        let n = box(holder, o)
        emitKids(n, frame.origin)
        layout(rest.0, rest.1)
        Session.shared.matches = matches
        return n
    }
}
