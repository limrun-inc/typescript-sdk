struct Presentation {
    let ctx: _BuildContext
    /// Alerts and sheets take the color away from what is tinted in the bars behind them, as UIKit does.
    var dimsTint = false
    let build: (_BuildContext) -> LayoutElement
}

extension LayerSpec {
    func dimTint(_ env: EnvironmentValues) {
        let isBehind = Session.shared.presentations.contains { $0.dimsTint && $0.ctx.env.f.level >= env.f.level }
        guard isBehind else { return }
        look.filters.append(.saturation(0))
        look.opacity *= 0.6
    }
}
extension View {
    func losesTint(_ isTinted: Bool = true) -> some View {
        Built { c in
            let e = EffectElement(c, c.one(self))
            e.setup = { d, _ in if isTinted { d.dimTint(c.env) } }
            return [e]
        }
    }
}

final class PresentationElement: LayoutElement {
    var draw: (PresentationElement, LayerSpec, CGPoint) -> Void = { _, _, _ in },
        put: (PresentationElement) -> Void = { _ in }
    /// What the content lies on.
    let panel: GlassPanel
    init(_ c: _BuildContext, _ k: LayoutElement, _ role: Semantics.Role) {
        panel = c.slot(100, GlassPanel()).v
        panel.responder.semantics = Semantics(role)
        super.init(c, 12)
        kids = [k]
    }
    override func arrange(_ p: Proposal) { put(self) }
    override func emit(_ d: LayerSpec, _ o: CGPoint) { draw(self, d, o) }

    /// Covers everything below, and closes the presentation when it is tapped.
    func scrim(_ d: LayerSpec, _ o: CGPoint, isDark: Bool, _ tap: (() -> Void)?) {
        let n = box(d, o, isDark ? .fill(.rectangle, .color(RGBA(0, 0, 0, 0.2))) : .none, slot: 1)
        n.touchability = .solid
        n.timing = Session.shared.transaction?.timing
        if let tap { n.recognizers = [.tap(1, tap)] }
    }
    func show(
        _ d: LayerSpec, _ o: CGPoint, _ rect: CGRect, _ e: EnvironmentValues, _ style: GlassPanel.Style,
        _ shape: Silhouette
    ) -> LayerSpec {
        panel.appearance = Appearance(e)
        panel.style = style
        panel.shape = shape
        let n = box(d, o, rect: rect)
        n.component = panel
        n.timing = Session.shared.transaction?.timing
        return n
    }
}

extension LayoutElement {
    func context(_ c: _BuildContext) -> _BuildContext { c.child(.at(900 + domID % 97), SectionElement.self) }
}
