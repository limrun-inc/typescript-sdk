/// A layout element that is one of the system's controls, whatever the app puts into it.
@MainActor protocol Native: LayoutElement {}

/// Puts a native component into the layout. The component is made once and lives as long as the view.
final class ComponentElement<C: Component>: LayoutElement, Native {
    let component: C
    private let update: (C) -> Void
    /// Where the view numbered `index` goes, within the component. Without it, views fill the component, which is as
    /// large as they are.
    var place: ((_ component: C, _ index: Int, _ size: CGSize) -> CGRect)?

    /// `update` hands over the state of this render.
    init(
        _ c: _BuildContext, _ kids: [LayoutElement] = [], slot: Int = 0, _ make: () -> C,
        _ update: @escaping (C) -> Void
    ) {
        component = c.slot(100 + slot, make()).v
        self.update = update
        super.init(c, slot)
        self.kids = kids
    }
    private func prepare() {
        component.appearance = Appearance(env)
        update(component)
    }
    override func compute(_ p: Proposal) -> CGSize {
        if place == nil, let kid = kids.first { return kid.measure(p) }
        prepare()
        return component.sizeThatFits(width: p.width, height: p.height)
    }
    private func rect(_ i: Int) -> CGRect {
        place.map { $0(component, i, frame.size).offsetBy(dx: frame.minX, dy: frame.minY) } ?? frame
    }
    override func arrange(_ p: Proposal) {
        guard place != nil else { return super.arrange(p) }
        prepare()
        for (i, k) in kids.enumerated() {
            let r = rect(i)
            self.place(k, k.measure(Proposal(r.size)), in: r, .center, Proposal(r.size))
        }
    }
    override func emit(_ d: LayerSpec, _ o: CGPoint) {
        prepare()
        let n = box(d, o)
        n.component = component
        for (i, k) in kids.enumerated() {
            n.hostIndex = place == nil ? 0 : i
            k.emitAnchored(n, rect(i).origin)
        }
    }
}

extension Appearance {
    @MainActor init(_ e: EnvironmentValues) {
        self.init()
        isDark = e.colorScheme == .dark
        tint = Color.accentColor.rgba(e)
        isEnabled = e.isEnabled
    }
}
