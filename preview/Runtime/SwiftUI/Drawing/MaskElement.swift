final class MaskElement: LayoutElement {
    override func edge(_ top: Bool) -> EdgeKind { kids[0].edge(top) }
    let a: Alignment
    init(_ c: _BuildContext, _ e: LayoutElement, _ m: LayoutElement, _ a: Alignment) {
        self.a = a
        super.init(c)
        adopt(e)
        kids.append(m)
    }
    override func arrange(_ p: Proposal) {
        kids[0].layout(frame, p)
        place(kids[1], kids[1].measure(Proposal(frame.size)), in: frame, a, Proposal(frame.size))
    }
    override func emit(_ d: LayerSpec, _ o: CGPoint) {
        let n = box(d, o)
        let mask = LayerSpec(domID + 1, CGRect(origin: .zero, size: frame.size))
        kids[1].emitAnchored(mask, frame.origin)
        n.mask = mask
        kids[0].emitAnchored(n, frame.origin)
    }
}
