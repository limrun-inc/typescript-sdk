final class ZElement: LayoutElement {
    override func edge(_ top: Bool) -> EdgeKind { only(top) }
    let a: Alignment
    init(_ c: _BuildContext, _ a: Alignment, _ kids: [LayoutElement], slot: Int = 0) {
        self.a = a
        super.init(c, slot)
        self.kids = kids
        if kids.count == 1 {
            traits = kids[0].traits
            traits.anchor = false
            traits.hGuides = []
            traits.vGuides = []
        }
    }
    /// Sizes under a proposal, and how far each side of the alignment they reach. Only those with the highest priority
    /// count.
    private func reach(_ p: Proposal) -> (left: CGFloat, right: CGFloat, top: CGFloat, bottom: CGFloat) {
        let highest = kids.map(\.traits.priority).max()
        return kids.reduce(into: (0, 0, 0, 0)) { r, k in
            guard k.traits.priority == highest else { return }
            let s = k.measure(p)
            let (x, y) = (k.hGuide(a.horizontal, s), k.vGuide(a.vertical, s))
            r = (max(r.0, x), max(r.1, s.width - x), max(r.2, y), max(r.3, s.height - y))
        }
    }
    override func compute(_ p: Proposal) -> CGSize {
        let r = reach(p)
        return CGSize(width: r.left + r.right, height: r.top + r.bottom)
    }
    override func arrange(_ p: Proposal) {
        let r = reach(p)
        // All are then offered the size of the stack, so a shape without a size of its own fills it.
        let whole = Proposal(CGSize(width: r.left + r.right, height: r.top + r.bottom))
        for k in kids {
            let s = k.measure(whole)
            k.layout(
                CGRect(
                    x: frame.minX + r.left - k.hGuide(a.horizontal, s),
                    y: frame.minY + r.top - k.vGuide(a.vertical, s), width: s.width, height: s.height), whole)
        }
    }
}
