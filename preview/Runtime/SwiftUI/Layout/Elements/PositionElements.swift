final class OffsetElement: LayoutElement {
    override func edge(_ top: Bool) -> EdgeKind { only(top) }
    let dx: CGFloat, dy: CGFloat
    init(_ c: _BuildContext, _ dx: CGFloat, _ dy: CGFloat, _ e: LayoutElement) {
        self.dx = dx
        self.dy = dy
        super.init(c)
        adopt(e)
    }
    override func arrange(_ p: Proposal) { kids[0].layout(frame.offsetBy(dx: dx, dy: dy), p) }
}

final class PositionElement: LayoutElement {
    let at: CGPoint
    init(_ c: _BuildContext, _ p: CGPoint, _ e: LayoutElement) {
        at = p
        super.init(c)
        adopt(e)
    }
    override func compute(_ p: Proposal) -> CGSize {
        let s = kids[0].measure(p)
        return CGSize(width: p.width ?? s.width, height: p.height ?? s.height)
    }
    override func passedH(_ g: HorizontalAlignment, _ s: CGSize) -> CGFloat? {
        let k = kids[0].measure(Proposal(s))
        return super.passedH(g, k).map { $0 + at.x - k.width / 2 }
    }
    override func passedV(_ g: VerticalAlignment, _ s: CGSize) -> CGFloat? {
        let k = kids[0].measure(Proposal(s))
        return super.passedV(g, k).map { $0 + at.y - k.height / 2 }
    }
    override func arrange(_ p: Proposal) {
        let s = kids[0].measure(p)
        kids[0].layout(
            CGRect(
                x: frame.minX + at.x - s.width / 2, y: frame.minY + at.y - s.height / 2, width: s.width,
                height: s.height), p)
    }
}

final class IgnoreSafeElement: LayoutElement {
    let edges: Edge.Set
    init(_ c: _BuildContext, _ e: Edge.Set, _ k: LayoutElement) {
        edges = e
        super.init(c)
        adopt(k)
    }
    override func arrange(_ p: Proposal) {
        let r = SafeArea.current.expand(frame, edges)
        // Inside the expanded region there is no inset left on these edges.
        let saved = SafeArea.current
        for (e, kp) in [
            (Edge.Set.top, \EdgeInsets.top), (.bottom, \.bottom), (.leading, \.leading), (.trailing, \.trailing),
        ] as [(Edge.Set, WritableKeyPath<EdgeInsets, CGFloat>)] where edges.contains(e) {
            SafeArea.current.ignored[keyPath: kp] += SafeArea.current.insets[keyPath: kp]
            SafeArea.current.insets[keyPath: kp] = 0
        }
        place(kids[0], kids[0].measure(Proposal(r.size)), in: r, .center, Proposal(r.size))
        SafeArea.current = saved
    }
}
