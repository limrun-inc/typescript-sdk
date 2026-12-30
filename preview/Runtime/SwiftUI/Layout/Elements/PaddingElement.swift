class PaddingElement: LayoutElement {
    override func edge(_ top: Bool) -> EdgeKind { (top ? i.top : i.bottom) == 0 ? only(top) : .box }
    let i: EdgeInsets
    init(_ c: _BuildContext, _ i: EdgeInsets, _ e: LayoutElement, slot: Int = 0) {
        self.i = i
        super.init(c, slot)
        adopt(e)
    }
    private func inner(_ p: Proposal) -> Proposal {
        Proposal(width: p.width.map { max(0, $0 - i.w) }, height: p.height.map { max(0, $0 - i.h) })
    }
    override func compute(_ p: Proposal) -> CGSize {
        let s = kids[0].measure(inner(p))
        return CGSize(width: max(0, s.width + i.w), height: max(0, s.height + i.h))
    }
    override func arrange(_ p: Proposal) {
        kids[0].layout(
            CGRect(
                x: frame.minX + i.leading, y: frame.minY + i.top, width: frame.width - i.w, height: frame.height - i.h),
            inner(p))
    }
    override func passedH(_ a: HorizontalAlignment, _ s: CGSize) -> CGFloat? {
        super.passedH(a, CGSize(width: s.width - i.w, height: s.height - i.h)).map { $0 + i.leading }
    }
    override func passedV(_ a: VerticalAlignment, _ s: CGSize) -> CGFloat? {
        super.passedV(a, CGSize(width: s.width - i.w, height: s.height - i.h)).map { $0 + i.top }
    }
}

/// Padding that counts as safe area, so what is inside can still reach under it.
final class SafePaddingElement: PaddingElement {
    override func edge(_ top: Bool) -> EdgeKind { .box }
    override func arrange(_ p: Proposal) {
        let saved = SafeArea.current
        let (outer, inner) = (saved.expand(frame), frame.inset(i))
        SafeArea.current = SafeArea(
            container: outer,
            insets: EdgeInsets(
                top: inner.minY - outer.minY, leading: inner.minX - outer.minX, bottom: outer.maxY - inner.maxY,
                trailing: outer.maxX - inner.maxX))
        super.arrange(p)
        SafeArea.current = saved
    }
}
