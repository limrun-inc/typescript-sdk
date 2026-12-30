public struct Menu<Label: View, Content: View>: _Primitive {
    let l: Label, c: Content, primary: (() -> Void)?
    public init(@ViewBuilder content: () -> Content, @ViewBuilder label: () -> Label) {
        self.init(primary: nil, content: content, label: label)
    }
    public init(
        @ViewBuilder content: () -> Content, @ViewBuilder label: () -> Label, primaryAction: @escaping () -> Void
    ) {
        self.init(primary: primaryAction, content: content, label: label)
    }
    init(primary: (() -> Void)?, @ViewBuilder content: () -> Content, @ViewBuilder label: () -> Label) {
        l = label()
        c = content()
        self.primary = primary
    }
    public func _build(_ x: _BuildContext) -> [LayoutElement] {
        if x.env.f.menu != nil { return x.build(c, 5) }
        let open = x.local(0, false)
        let at = x.slot(1, CGRect.zero)
        let me = c
        let show = { withAnimation(.snappy(duration: 0.25)) { open.wrappedValue = true } }
        let button = Button(action: primary ?? show) { l }
        // With an action of its own, the menu opens for a finger that stays.
        let e =
            primary == nil
            ? x.one(button, 1)
            : x.one(button.highPriorityGesture(LongPressGesture().onEnded { _ in show() }), 1)
        let w = EffectElement(x, e)
        w.onLayout = { at.v = $0.frame.offsetBy(dx: 0, dy: -($0.env.f.geoScroll?.offset ?? 0)) }
        if open.wrappedValue {
            Session.shared.presentations.append(
                menuLayer(
                    x.child(.at(60), Menu.self), at: at,
                    close: { withAnimation(.easeOut(duration: 0.15)) { open.wrappedValue = false } }
                ) { $0.build(me) })
        }
        return [w]
    }
}

extension Menu where Label == Text {
    public init(_ k: LocalizedStringKey, @ViewBuilder content: () -> Content) {
        self.init(content: content) { Text(k) }
    }
    @_disfavoredOverload public init<S: StringProtocol>(_ s: S, @ViewBuilder content: () -> Content) {
        self.init(content: content) { Text(s) }
    }
    @_disfavoredOverload public init(_ r: LocalizedStringResource, @ViewBuilder content: () -> Content) {
        self.init(content: content) { Text(r) }
    }
}

extension Menu where Label == SwiftUI.Label<Text, Image> {
    public init(_ k: LocalizedStringKey, systemImage: String, @ViewBuilder content: () -> Content) {
        self.init(content: content) { SwiftUI.Label(k, systemImage: systemImage) }
    }
    @_disfavoredOverload public init<S: StringProtocol>(
        _ s: S, systemImage: String, @ViewBuilder content: () -> Content
    ) { self.init(content: content) { SwiftUI.Label(s, systemImage: systemImage) } }
}

public struct MenuOrder: Sendable { public static let automatic = Self(), fixed = Self(), priority = Self() }
