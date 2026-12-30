final class PageElement: LayoutElement {
    let pick: Int, hasDots: Bool, set: (Int) -> Void
    private let view: Components.ScrollView, dots: PageControl
    /// The page that was shown last.
    private let last: Ref<Int?>
    init(_ c: _BuildContext, _ k: [LayoutElement], _ p: Int, _ d: Bool, _ s: @escaping (Int) -> Void) {
        pick = p
        hasDots = d
        view = c.slot(100, Components.ScrollView()).v
        dots = c.slot(101, PageControl()).v
        last = c.slot(102, Int?.none)
        set = s
        super.init(c, 7)
        kids = k
    }
    override func compute(_ p: Proposal) -> CGSize {
        CGSize(width: p.width ?? 390, height: p.height ?? kids.map { $0.measure(p).height }.max() ?? 100)
    }
    override func arrange(_ p: Proposal) {
        let s = SafeArea.current
        for (i, k) in kids.enumerated() {
            let r = frame.offsetBy(dx: CGFloat(i) * frame.width, dy: 0)
            SafeArea.current = SafeArea(
                container: CGRect(x: r.minX, y: s.container.minY, width: r.width, height: s.container.height),
                insets: s.insets)
            place(k, k.measure(Proposal(r.size)), in: r, .center, Proposal(r.size))
        }
        SafeArea.current = s
    }
    override func emit(_ d: LayerSpec, _ o: CGPoint) {
        let (w, set, pick, count, view, last) = (frame.width, set, pick, kids.count, view, last)
        view.appearance = Appearance(env)
        view.contentSize = CGSize(width: w * CGFloat(count), height: frame.height)
        (view.scrollsAcross, view.scrollsDown, view.isPaging) = (true, false, true)
        view.stopped = { p in
            let i = min(count - 1, max(0, Int((p.x / max(1, w)).rounded())))
            last.v = i
            if i != pick { set(i) }
        }
        if last.v != pick {
            let isAnimated = last.v != nil && (Session.shared.transaction != nil || env.movesToPages)
            last.v = pick
            Session.shared.afterCommit.append {
                view.scroll(to: CGPoint(x: CGFloat(pick) * w, y: 0), isAnimated: isAnimated)
            }
        }
        let n = box(d, o)
        n.component = view
        emitKids(n, frame.origin)
        guard hasDots, count > 1 else { return }
        dots.count = count
        dots.current = pick
        let size = dots.sizeThatFits(width: nil, height: nil)
        box(
            d, o, slot: 1,
            rect: CGRect(
                x: frame.midX - size.width / 2, y: frame.maxY - 24, width: size.width, height: size.height)
        ).component = dots
    }
}
