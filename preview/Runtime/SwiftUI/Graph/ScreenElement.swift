final class ScreenElement: LayoutElement {
    private let ctx: _BuildContext
    init(_ c: _BuildContext) {
        ctx = c
        super.init(c, 0)
    }
    override func arrange(_ p: Proposal) {
        fillScreen(with: kids[0])
        let safe = SafeArea.current
        showPresentations(safe)
        Session.shared.presentations += UIViewController.presentations(ctx) + UIWindow.presentations(ctx)
        showPresentations(safe)
    }
    private func showPresentations(_ safe: SafeArea) {
        // Views in a GeometryReader exist only once it has its place, and what is presented may present more. So the
        // list grows while we walk it.
        var i = kids.count - 1
        while i < Session.shared.presentations.count {
            let p = Session.shared.presentations[i]
            let k = p.build(p.ctx)
            kids.append(k)
            SafeArea.current = safe
            k.layout(frame, Proposal(frame.size))
            i += 1
        }
    }
    override func emit(_ d: LayerSpec, _ o: CGPoint) {
        box(d, o, .fill(.rectangle, .color(Color.systemBackground.rgba(env))))
        super.emit(d, o)
    }
}

extension LayoutElement {
    /// Lays out what a window shows, clear of the bars.
    func fillScreen(with content: LayoutElement) {
        let safe = SafeArea(container: frame, insets: Session.shared.insets)
        SafeArea.current = safe
        let r = safe.rect
        let s = content.measure(Proposal(r.size))
        content.layout(
            CGRect(x: r.midX - s.width / 2, y: r.midY - s.height / 2, width: s.width, height: s.height),
            Proposal(r.size))
        SafeArea.current = safe
    }
}
