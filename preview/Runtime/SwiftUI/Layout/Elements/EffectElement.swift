/// A layer around a view that changes how all of it looks or what it reacts to.
final class EffectElement: LayoutElement {
    typealias Look = (EffectElement, inout LayerProperties) -> Void
    override func edge(_ top: Bool) -> EdgeKind { only(top) }
    let look: Look
    var setup: ((LayerSpec, EffectElement) -> Void)?
    var onLayout: ((EffectElement) -> Void)?
    init(_ c: _BuildContext, _ e: LayoutElement, slot: Int = 0, _ look: @escaping Look = { _, _ in }) {
        self.look = look
        super.init(c, slot)
        adopt(e)
    }
    override func arrange(_ p: Proposal) {
        super.arrange(p)
        onLayout?(self)
    }
    override func emit(_ d: LayerSpec, _ o: CGPoint) {
        let n = box(d, o)
        look(self, &n.look)
        setup?(n, self)
        emitKids(n, frame.origin)
    }
}
