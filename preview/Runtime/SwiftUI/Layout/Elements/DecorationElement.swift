/// Background and overlay: secondary content sized to the primary.
final class DecorationElement: LayoutElement {
    override func edge(_ top: Bool) -> EdgeKind { kids[0].edge(top) }
    let over: Bool, a: Alignment, bleed: Edge.Set?
    init(
        _ c: _BuildContext, main: LayoutElement, decor: [LayoutElement], over: Bool, _ a: Alignment,
        bleed: Edge.Set? = nil
    ) {
        self.over = over
        self.a = a
        self.bleed = bleed
        super.init(c)
        adopt(main)
        kids += decor
    }
    override func compute(_ p: Proposal) -> CGSize { kids[0].measure(p) }
    override func arrange(_ p: Proposal) {
        kids[0].layout(frame, p)
        let r = bleed.map { SafeArea.current.expand(frame, $0) } ?? frame
        for k in kids.dropFirst() { place(k, k.measure(Proposal(r.size)), in: r, a, Proposal(r.size)) }
    }
    override func emit(_ d: LayerSpec, _ o: CGPoint) {
        if over {
            for k in kids { k.emitAnchored(d, o) }
        } else {
            for k in kids.dropFirst() { k.emitAnchored(d, o) }
            kids[0].emitAnchored(d, o)
        }
    }
    override func passedH(_ g: HorizontalAlignment, _ s: CGSize) -> CGFloat? { kids[0].explicitH(g, s) }
    override func passedV(_ g: VerticalAlignment, _ s: CGSize) -> CGFloat? { kids[0].explicitV(g, s) }
}
