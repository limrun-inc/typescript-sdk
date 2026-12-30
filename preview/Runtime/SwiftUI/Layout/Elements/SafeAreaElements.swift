final class SafeInsetElement: LayoutElement {
    let edge: VerticalEdge, h: HorizontalAlignment, gap: CGFloat
    init(
        _ c: _BuildContext, _ main: LayoutElement, _ bar: LayoutElement, _ e: VerticalEdge, _ h: HorizontalAlignment,
        _ gap: CGFloat
    ) {
        edge = e
        self.h = h
        self.gap = gap
        super.init(c)
        adopt(main)
        kids.append(bar)
    }
    override func compute(_ p: Proposal) -> CGSize {
        let b = kids[1].measure(Proposal(width: p.width, height: nil))
        let s = kids[0].measure(Proposal(width: p.width, height: p.height.map { max(0, $0 - b.height - gap) }))
        return CGSize(width: max(s.width, b.width), height: s.height + b.height + gap)
    }
    override func arrange(_ p: Proposal) {
        let b = kids[1].measure(Proposal(width: frame.width, height: nil))
        let saved = SafeArea.current
        let hh = b.height + gap
        let y = edge == .top ? frame.minY : frame.maxY - b.height
        // The bar overlaps the content's insets, so scroll views run underneath it.
        let inner = CGRect(
            x: frame.minX, y: frame.minY + (edge == .top ? hh : 0), width: frame.width,
            height: max(0, frame.height - hh))
        if edge == .top { SafeArea.current.insets.top += hh } else { SafeArea.current.insets.bottom += hh }
        place(kids[0], kids[0].measure(Proposal(inner.size)), in: inner, .center, Proposal(inner.size))
        SafeArea.current = saved
        kids[1].layout(
            CGRect(x: frame.minX + (frame.width - b.width) * h.frac, y: y, width: b.width, height: b.height),
            Proposal(width: frame.width, height: b.height))
    }
}

final class RelativeElement: LayoutElement {
    let ax: Axis.Set, a: Alignment, length: (CGFloat, Axis) -> CGFloat
    init(
        _ c: _BuildContext, _ ax: Axis.Set, _ a: Alignment, _ e: LayoutElement,
        _ length: @escaping (CGFloat, Axis) -> CGFloat
    ) {
        (self.ax, self.a, self.length) = (ax, a, length)
        super.init(c)
        adopt(e)
    }
    private var q: CGSize {
        let s = env.f.geoScroll?.size ?? SafeArea.current.rect.size
        return CGSize(
            width: ax.contains(.horizontal) ? length(s.width, .horizontal) : 0,
            height: ax.contains(.vertical) ? length(s.height, .vertical) : 0)
    }
    private func inner(_ p: Proposal) -> Proposal {
        Proposal(
            width: ax.contains(.horizontal) ? q.width : p.width, height: ax.contains(.vertical) ? q.height : p.height)
    }
    override func compute(_ p: Proposal) -> CGSize {
        let i = inner(p)
        let s = kids[0].measure(i)
        return CGSize(
            width: ax.contains(.horizontal) ? q.width : s.width, height: ax.contains(.vertical) ? q.height : s.height)
    }
    override func arrange(_ p: Proposal) {
        let i = Proposal(frame.size)
        place(kids[0], kids[0].measure(i), in: frame, a, i)
    }
}
