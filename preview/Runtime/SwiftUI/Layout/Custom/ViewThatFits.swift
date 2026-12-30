final class ViewThatFitsElement: LayoutElement {
    let axes: Axis.Set
    var pick = 0
    init(_ c: _BuildContext, _ a: Axis.Set, _ k: [LayoutElement]) {
        axes = a
        super.init(c)
        kids = k
    }
    private func choose(_ p: Proposal) -> Int {
        for (i, k) in kids.enumerated() {
            let s = k.measure(.unspecified)
            if (!axes.contains(.horizontal) || s.width <= (p.width ?? .infinity) + 0.5)
                && (!axes.contains(.vertical) || s.height <= (p.height ?? .infinity) + 0.5)
            {
                return i
            }
        }
        return max(0, kids.count - 1)
    }
    override func compute(_ p: Proposal) -> CGSize { kids.isEmpty ? .zero : kids[choose(p)].measure(p) }
    override func arrange(_ p: Proposal) {
        guard !kids.isEmpty else { return }
        pick = choose(p)
        kids[pick].layout(frame, p)
    }
    override func emit(_ d: LayerSpec, _ o: CGPoint) { if !kids.isEmpty { kids[pick].emitAnchored(d, o) } }
}

public struct ViewThatFits<Content: View>: _Primitive {
    let a: Axis.Set, c: Content
    public init(in a: Axis.Set = [.horizontal, .vertical], @ViewBuilder content: () -> Content) {
        self.a = a
        c = content()
    }
    public func _build(_ x: _BuildContext) -> [LayoutElement] { [ViewThatFitsElement(x, a, x.build(c))] }
}
