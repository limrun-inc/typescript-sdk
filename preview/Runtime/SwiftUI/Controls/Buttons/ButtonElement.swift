final class ButtonElement: LayoutElement {
    override func edge(_ top: Bool) -> EdgeKind { only(top) }
    var action: () -> Void = {}, press: Binding<Bool>?, dim = true, fillsRow = false, label: String?
    /// Whether a finger between the parts of its label misses it.
    var hasGaps = false
    /// Whether a toolbar gives it glass of its own, and the color of that.
    var isProminent = false, barFill: RGBA?
    init(_ c: _BuildContext, _ e: LayoutElement) {
        super.init(c, 9)
        adopt(e)
    }
    /// Something larger around the button, like its row, is pressed in its place.
    var isPressedOutside = false
    override func emit(_ d: LayerSpec, _ o: CGPoint) {
        let n = box(d, o)
        if !isPressedOutside { makeButton(n) }
        emitKids(n, frame.origin)
    }
    func makeButton(_ n: LayerSpec) {
        var s = Semantics(.button)
        s.isEnabled = env.isEnabled
        n.semantics = s
        if !hasGaps { n.touchability = .solid }
        guard env.isEnabled else { return }
        n.reach = .fingerReach
        n.recognizers = [.tap(1, action)]
        if dim { n.pressedLook = { $0.opacity *= 0.5 } }
        if let press { n.react = { $0.pressed = { press.wrappedValue = $0 } } }
    }
}

/// A tappable region around any view.
struct Tappable<L: View>: _Primitive {
    let action: () -> Void, dim: Bool, label: L
    /// Whether a list row with only this button in it is that button. A button with a style of its own is not.
    let fillsRow: Bool
    /// Whether a finger between the parts of the label misses it.
    let hasGaps: Bool
    var press: Binding<Bool>?
    var isProminent = false, barFill: RGBA?
    init(
        dim: Bool = true, fillsRow: Bool = false, hasGaps: Bool = false, press: Binding<Bool>? = nil,
        _ a: @escaping () -> Void,
        @ViewBuilder label: () -> L
    ) {
        action = a
        self.dim = dim
        self.fillsRow = fillsRow
        self.hasGaps = hasGaps
        self.press = press
        self.label = label()
    }
    func _build(_ c: _BuildContext) -> [LayoutElement] {
        let e = ButtonElement(c, c.one(label))
        e.action = action
        e.dim = dim
        e.fillsRow = fillsRow
        e.hasGaps = hasGaps
        e.press = press
        e.env = c.env
        e.isProminent = isProminent
        e.barFill = barFill
        if fillsRow, let r = c.env.f.row, c.env.isEnabled { r.buttons.append((action, e)) }
        return [e]
    }
}
