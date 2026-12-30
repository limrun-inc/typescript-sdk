public struct Toggle<Label: View>: _Primitive {
    let b: Binding<Bool>, l: Label
    public init(isOn: Binding<Bool>, @ViewBuilder label: () -> Label) {
        b = isOn
        l = label()
    }
    public func _build(_ c: _BuildContext) -> [LayoutElement] {
        if let m = c.env.f.menu {
            return c.build(
                MenuRow(scope: m, role: nil, action: { b.wrappedValue.toggle() }, label: l, check: b.wrappedValue), 2)
        }
        return make(c.env.f.toggleStyle, c)
    }
    private func make<S: ToggleStyle>(_ s: S, _ c: _BuildContext) -> [LayoutElement] {
        connect(s, c)
        return c.build(s.makeBody(configuration: .init(label: .init(v: AnyView(l)), b: b)))
    }
}

extension Toggle where Label == Text {
    public init(_ k: LocalizedStringKey, isOn: Binding<Bool>) { self.init(isOn: isOn) { Text(k) } }
    @_disfavoredOverload public init<S: StringProtocol>(_ s: S, isOn: Binding<Bool>) {
        self.init(isOn: isOn) { Text(s) }
    }
}

extension Toggle where Label == SwiftUI.Label<Text, Image> {
    public init(_ k: LocalizedStringKey, systemImage: String, isOn: Binding<Bool>) {
        self.init(isOn: isOn) { SwiftUI.Label(k, systemImage: systemImage) }
    }
    @_disfavoredOverload public init<S: StringProtocol>(_ s: S, systemImage: String, isOn: Binding<Bool>) {
        self.init(isOn: isOn) { SwiftUI.Label(s, systemImage: systemImage) }
    }
}
