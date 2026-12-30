final class FrameElement: LayoutElement {
    /// A frame without a height leaves the spacing of what is in it.
    override func edge(_ top: Bool) -> EdgeKind { h == nil ? only(top) : .box }
    let w: CGFloat?, h: CGFloat?, a: Alignment
    init(_ c: _BuildContext, _ w: CGFloat?, _ h: CGFloat?, _ a: Alignment, _ e: LayoutElement, slot: Int = 0) {
        self.w = w.map { max(0, $0) }
        self.h = h.map { max(0, $0) }
        self.a = a
        super.init(c, slot)
        adopt(e)
    }
    private func inner(_ p: Proposal) -> Proposal { Proposal(width: w ?? p.width, height: h ?? p.height) }
    override func compute(_ p: Proposal) -> CGSize {
        if let w, let h { return CGSize(width: w, height: h) }
        let s = kids[0].measure(inner(p))
        return CGSize(width: w ?? s.width, height: h ?? s.height)
    }
    override func arrange(_ p: Proposal) {
        let q = inner(p)
        place(kids[0], kids[0].measure(q), in: frame, a, q)
    }
    override func passedH(_ g: HorizontalAlignment, _ s: CGSize) -> CGFloat? {
        let k = kids[0].measure(Proposal(s))
        return super.passedH(g, k).map { $0 + start(of: kids[0], k, in: s, a).x }
    }
    override func passedV(_ g: VerticalAlignment, _ s: CGSize) -> CGFloat? {
        let k = kids[0].measure(Proposal(s))
        return super.passedV(g, k).map { $0 + start(of: kids[0], k, in: s, a).y }
    }
}

final class FlexFrameElement: LayoutElement {
    override func edge(_ top: Bool) -> EdgeKind { minH == nil && idealH == nil && maxH == nil ? only(top) : .box }
    var minW, idealW, maxW, minH, idealH, maxH: CGFloat?, a = Alignment.center
    /// Lazy stacks keep the guides of what is in them to themselves.
    var passesGuides = true
    init(_ c: _BuildContext, slot: Int = 0) { super.init(c, slot) }
    private func inner(_ p: Proposal) -> Proposal {
        Proposal(
            width: p.width.map { $0.clamp(minW, maxW) } ?? idealW ?? nil,
            height: p.height.map { $0.clamp(minH, maxH) } ?? idealH ?? nil)
    }
    private func dim(_ p: CGFloat?, _ kid: CGFloat, _ lo: CGFloat?, _ ideal: CGFloat?, _ hi: CGFloat?) -> CGFloat {
        guard let p else { return (ideal ?? kid).clamp(lo, hi) }
        switch (lo, hi) {
        case (nil, nil): return kid
        case (let lo?, nil): return max(lo, kid)
        case (nil, let hi?): return min(hi, max(kid, p))
        case (let lo?, let hi?): return p.clamp(lo, hi)
        }
    }
    override func compute(_ p: Proposal) -> CGSize {
        let s = kids[0].measure(inner(p))
        return CGSize(
            width: dim(p.width, s.width, minW, idealW, maxW), height: dim(p.height, s.height, minH, idealH, maxH))
    }
    override func arrange(_ p: Proposal) {
        let q = Proposal(
            width: maxW != nil || minW != nil ? frame.width : inner(p).width,
            height: maxH != nil || minH != nil ? frame.height : inner(p).height)
        place(kids[0], kids[0].measure(q), in: frame, a, q)
    }
    override func passedH(_ g: HorizontalAlignment, _ s: CGSize) -> CGFloat? {
        guard passesGuides else { return nil }
        let k = kids[0].measure(Proposal(s))
        return super.passedH(g, k).map { $0 + start(of: kids[0], k, in: s, a).x }
    }
    override func passedV(_ g: VerticalAlignment, _ s: CGSize) -> CGFloat? {
        guard passesGuides else { return nil }
        let k = kids[0].measure(Proposal(s))
        return super.passedV(g, k).map { $0 + start(of: kids[0], k, in: s, a).y }
    }
}

final class FixedElement: LayoutElement {
    override func edge(_ top: Bool) -> EdgeKind { only(top) }
    let h: Bool, v: Bool
    init(_ c: _BuildContext, _ h: Bool, _ v: Bool, _ e: LayoutElement) {
        self.h = h
        self.v = v
        super.init(c)
        adopt(e)
    }
    private func inner(_ p: Proposal) -> Proposal { Proposal(width: h ? nil : p.width, height: v ? nil : p.height) }
    override func compute(_ p: Proposal) -> CGSize { kids[0].measure(inner(p)) }
    override func arrange(_ p: Proposal) { kids[0].layout(frame, inner(p)) }
}

final class AspectElement: LayoutElement {
    override func edge(_ top: Bool) -> EdgeKind { only(top) }
    let ratio: CGFloat?, fill: Bool
    init(_ c: _BuildContext, _ r: CGFloat?, _ fill: Bool, _ e: LayoutElement) {
        ratio = r
        self.fill = fill
        super.init(c)
        adopt(e)
    }
    private func fit(_ p: Proposal) -> Proposal {
        let ideal = kids[0].measure(.unspecified)
        let r = ratio ?? (ideal.height > 0 ? ideal.width / ideal.height : 1)
        guard r > 0, r.isFinite else { return p }
        switch (p.width, p.height) {
        case (nil, nil): return Proposal(width: ideal.width, height: ratio == nil ? ideal.height : ideal.width / r)
        case (let w?, nil): return Proposal(width: w, height: w / r)
        case (nil, let h?): return Proposal(width: h * r, height: h)
        case (let w?, let h?):
            if w.isInfinite && h.isInfinite { return p }
            let byWidth = fill ? w / r > h : w / r < h
            return byWidth ? Proposal(width: w, height: w / r) : Proposal(width: h * r, height: h)
        }
    }
    override func compute(_ p: Proposal) -> CGSize { kids[0].measure(fit(p)) }
    override func arrange(_ p: Proposal) { kids[0].layout(frame, Proposal(frame.size)) }
}
