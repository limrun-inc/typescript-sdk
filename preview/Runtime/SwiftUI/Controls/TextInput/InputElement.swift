final class InputElement: LayoutElement {
    let text: Binding<String>, kind: String, multi: Bool, fill: Bool
    private let f: Font, field: TextInput, prompt: TextElement
    init(
        _ c: _BuildContext, _ t: Binding<String>, _ prompt: Text, kind: String = "text", multi: Bool = false,
        fill: Bool = false
    ) {
        text = t
        self.kind = kind
        self.multi = multi
        self.fill = fill
        f = c.env.resolvedFont
        field = c.slot(100, TextInput()).v
        // What the prompt says about its own looks counts, and what the field says does not.
        var quiet = c
        quiet.env.f.foreground = .color(c.env.f.promptColor ?? Appearance(c.env).pick(.placeholder))
        // The slots of this element are for the field.
        self.prompt = TextElement(quiet, prompt, slot: 2)
        super.init(c)
        guard let focus = c.env.f.focus else { return }
        // Focus moves when the app asks for something else than what it asked for, or was told, last.
        let wanted = c.slot(101, false)
        let now = focus.get()
        let field = field
        if now != wanted.v, now != field.isFocused {
            Session.shared.afterCommit.append { if now { field.focus(atEnd: true) } else { field.blur() } }
        }
        wanted.v = now
    }
    private func prepare() {
        let e = env
        field.appearance = Appearance(e)
        field.text = text.wrappedValue
        field.label = prompt.plain
        field.prompt = { [prompt] in prompt.asPrompt(width: $0) }
        field.lineHeight = f.line
        field.color = ForegroundStyle().paint(e).solid ?? field.appearance.pick(.label)
        field.inset = fill ? CGSize(width: 5, height: 8) : .zero
        var input = Semantics.Input(face: f.face)
        input.isMultiline = multi || fill
        input.isSecure = kind == "password"
        input.alignment = e.f.align.fraction
        input.returnKey = e.f.submitLabel.s
        input.content = e.f.contentType.isEmpty ? "off" : e.f.contentType
        input.capitalizes = e.f.autocap
        input.corrects = e.f.autocorrect
        input.keyboard = e.f.keyboard.inputMode
        field.input = input
        let (text, focus, submit) = (text, e.f.focus, e.f.submit)
        field.changed = {
            text.wrappedValue = $0
            _invalidate()
        }
        field.focused = { focus?.set($0) }
        field.submitted =
            submit.isEmpty
            ? nil
            : { submit.reversed().forEach { $0() } }
    }
    override func compute(_ p: Proposal) -> CGSize {
        let w = p.width.map { $0.isFinite ? $0 : 10_000 } ?? 120
        if fill { return CGSize(width: w, height: p.height ?? 100) }
        prepare()
        let h = field.sizeThatFits(width: w, height: nil).height
        return CGSize(width: w, height: multi ? min(h, CGFloat(env.lineLimit ?? 1000) * f.line) : h)
    }
    override func passedV(_ a: VerticalAlignment, _ s: CGSize) -> CGFloat? {
        a.isBaseline ? ((multi || fill ? f.line : s.height) - f.height) / 2 + f.ascent : nil
    }
    override func emit(_ d: LayerSpec, _ o: CGPoint) {
        prepare()
        box(d, o).component = field
    }
}
