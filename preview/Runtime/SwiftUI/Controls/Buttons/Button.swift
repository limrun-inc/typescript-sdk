public struct ButtonRole: Equatable, Sendable {
    let n: Int
    public static let destructive = Self(n: 0), cancel = Self(n: 1), confirm = Self(n: 2), close = Self(n: 3)
}

public enum ButtonRepeatBehavior: Sendable { case automatic, enabled, disabled }

public struct Button<Label: View>: _Primitive {
    let role: ButtonRole?, action: () -> Void, label: Label
    public init(action: @escaping @MainActor () -> Void, @ViewBuilder label: () -> Label) {
        role = nil
        self.action = withoutMainActor(action)
        self.label = label()
    }
    public init(role: ButtonRole?, action: @escaping @MainActor () -> Void, @ViewBuilder label: () -> Label) {
        self.role = role
        self.action = withoutMainActor(action)
        self.label = label()
    }
    public func _build(_ c: _BuildContext) -> [LayoutElement] {
        if let m = c.env.f.menu { return c.build(MenuRow(scope: m, role: role, action: action, label: label), 2) }
        return make(c.env.f.buttonStyle, c)
    }
    private func make<S: PrimitiveButtonStyle>(_ s: S, _ c: _BuildContext) -> [LayoutElement] {
        c.build(s.makeBody(configuration: .init(role: role, label: .init(v: AnyView(label)), action: action)))
    }
}

func withoutMainActor(_ f: @escaping @MainActor () -> Void) -> () -> Void { { MainActor.assumeIsolated { f() } } }

extension Button where Label == Text {
    public init(_ k: LocalizedStringKey, role: ButtonRole? = nil, action: @escaping @MainActor () -> Void) {
        self.init(role: role, action: action) { Text(k) }
    }
    @_disfavoredOverload public init<S: StringProtocol>(
        _ s: S, role: ButtonRole? = nil, action: @escaping @MainActor () -> Void
    ) { self.init(role: role, action: action) { Text(s) } }
}

extension Button where Label == SwiftUI.Label<Text, Image> {
    public init(
        _ k: LocalizedStringKey, systemImage: String, role: ButtonRole? = nil, action: @escaping @MainActor () -> Void
    ) { self.init(role: role, action: action) { SwiftUI.Label(k, systemImage: systemImage) } }
    @_disfavoredOverload public init<S: StringProtocol>(
        _ s: S, systemImage: String, role: ButtonRole? = nil, action: @escaping @MainActor () -> Void
    ) { self.init(role: role, action: action) { SwiftUI.Label(s, systemImage: systemImage) } }
}

extension Button where Label == AnyView {
    public init(role: ButtonRole, action: @escaping @MainActor () -> Void) {
        self.init(role: role, action: action) {
            AnyView(
                Image(
                    systemName: role == .cancel || role == .close ? "xmark" : role == .confirm ? "checkmark" : "trash"))
        }
    }
}
