@MainActor func alertLayer<A: View, M: View>(
    _ c: _BuildContext, _ title: Text, dialog: Bool, showTitle: Bool, at source: Ref<CGRect>? = nil,
    close: @escaping () -> Void, _ actions: A,
    _ message: M
) -> Presentation {
    Presentation(ctx: c, dimsTint: true) { c in
        var x = c.child(.at(0), MenuScope.self)
        x.env = c.env.presented
        x.env.f.menu = MenuScope(dialog ? .dialog : .alert, close)
        var a = x.build(actions, 1)
        let device = Session.shared.device
        let isBubble = dialog && (device.isPad || device.isLow)
        var hasOwn = false
        @MainActor func plain(_ e: LayoutElement) -> Bool {
            if e is InputElement { return true }
            return e.kids.contains { plain($0) }
        }
        hasOwn = a.contains { !plain($0) }
        if !hasOwn, !isBubble { a += x.build(Button(dialog ? "Cancel" : "OK", role: .cancel) {}, 2) }
        let fields = a.filter(plain)
        let buttons = a.filter { !plain($0) }
        let two = buttons.count == 2 && (!dialog || device.isLow)
        let head = x.one(
            VStack(alignment: .leading, spacing: 7.3) {
                if showTitle { title.font(.headline) }
                message.font(.subheadline).foregroundStyle(.secondary)
            }.frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 14).padding(.top, 6).padding(
                .bottom, 10.3), 3
        ) {
            $0.f.menu = nil
        }
        let isBare = isBubble && !showTitle && M.self == EmptyView.self
        let rows: [LayoutElement] =
            (isBare ? [] : [head])
            + fields.enumerated().map {
                PaddingElement(x, EdgeInsets(top: 0, leading: 8, bottom: 0, trailing: 8), $1, slot: 15 + $0 % 8)
            } + [
                two
                    ? StackElement(x, .horizontal, spacing: 8, buttons, slot: 5)
                    : StackElement(x, .vertical, spacing: 8, buttons, slot: 5)
            ]
        let stack = PaddingElement(
            x, EdgeInsets(top: 16, leading: 16, bottom: 16, trailing: 16),
            StackElement(x, .vertical, spacing: 10, rows, slot: 6), slot: 7)
        let p = PresentationElement(c, stack, .alert)
        var r = CGRect.zero
        var bubble: Bubble?
        p.put = { p in
            let w: CGFloat = isBubble ? (device.isPad ? 288 : 240) : dialog ? p.frame.width - 32 : 320
            let z = stack.measure(Proposal(width: w, height: nil))
            r = CGRect(
                x: (p.frame.width - w) / 2,
                y: dialog
                    ? p.frame.height - z.height - 24
                    : (p.frame.height + Session.shared.insets.top - Session.shared.insets.bottom - z.height) / 2,
                width: w, height: z.height
            )
            if isBubble, let source {
                let made = Bubble(CGSize(width: w, height: z.height), at: source.v, in: p.frame)
                bubble = made
                r = made.frame
            }
            stack.layout(r, Proposal(width: w, height: nil))
        }
        p.draw = { p, d, o in
            p.scrim(d, o, isDark: !isBubble, dialog ? close : nil)
            if let bubble {
                stack.emit(bubble.show(p, d, o, x.env), r.origin)
                return
            }
            let n = p.show(d, o, r, x.env, .thick, .rounded(34))
            if dialog {
                n.enter = { $0.transform.shift.height = 1.2 }
                n.exit = n.enter
            } else {
                n.enter = {
                    $0.transform.scale = CGSize(width: 1.15, height: 1.15)
                    $0.opacity = 0
                }
            }
            stack.emit(n, r.origin)
        }
        return p
    }
}

public struct Alert {
    let t: Text, m: Text?, b: [Button]
    public struct Button {
        let t: Text, r: ButtonRole?, a: () -> Void
        public static func `default`(_ t: Text, action: (() -> Void)? = {}) -> Self {
            .init(t: t, r: nil, a: action ?? {})
        }
        public static func cancel(_ t: Text = Text("Cancel"), action: (() -> Void)? = {}) -> Self {
            .init(t: t, r: .cancel, a: action ?? {})
        }
        public static func cancel(_ action: (() -> Void)?) -> Self { cancel(Text("Cancel"), action: action) }
        public static func destructive(_ t: Text, action: (() -> Void)? = {}) -> Self {
            .init(t: t, r: .destructive, a: action ?? {})
        }
    }
    public init(title: Text, message: Text? = nil, dismissButton: Button? = nil) {
        t = title
        m = message
        b = dismissButton.map { [$0] } ?? []
    }
    public init(title: Text, message: Text? = nil, primaryButton: Button, secondaryButton: Button) {
        t = title
        m = message
        b = [primaryButton, secondaryButton]
    }
    @MainActor var actions: some View { b.views }
}

extension Array<Alert.Button> {
    @MainActor var views: some View {
        ForEach(Swift.Array(self.enumerated()), id: \.offset) { _, x in
            SwiftUI.Button(role: x.r, action: { x.a() }) { x.t }
        }
    }
}

/// The older way to describe a confirmation dialog.
public struct ActionSheet {
    public typealias Button = Alert.Button
    let title: Text, message: Text?, buttons: [Button]
    public init(title: Text, message: Text? = nil, buttons: [Button] = [.cancel()]) {
        (self.title, self.message, self.buttons) = (title, message, buttons)
    }
}
