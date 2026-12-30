public struct TabRole: Sendable { public static let search = Self() }

public struct Tab<Value: Hashable, Content: View, Label: View>: _Primitive {
    let c: Content, l: Label, v: AnyHashable?
    public func _build(_ x: _BuildContext) -> [LayoutElement] {
        let e = ZElement(x, .center, [TabHold(x) { [c] in $0.build(c) }])
        let l = l
        e.traits.tab = { $0.build(l) }
        e.traits.tag = v ?? AnyHashable(x.node.id)
        return [e]
    }
}

final class TabHold: LayoutElement {
    let make: (_BuildContext) -> [LayoutElement], ctx: _BuildContext
    init(_ c: _BuildContext, _ f: @escaping (_BuildContext) -> [LayoutElement]) {
        make = f
        ctx = c
        super.init(c)
    }
}

extension Tab where Label == SwiftUI.Label<Text, Image> {
    public init(
        _ k: LocalizedStringKey, systemImage: String, value: Value, role: TabRole? = nil,
        @ViewBuilder content: () -> Content
    ) {
        c = content()
        l = SwiftUI.Label(k, systemImage: systemImage)
        v = plainHash(value)
    }
    @_disfavoredOverload public init<S: StringProtocol>(
        _ s: S, systemImage: String, value: Value, role: TabRole? = nil, @ViewBuilder content: () -> Content
    ) {
        c = content()
        l = SwiftUI.Label(s, systemImage: systemImage)
        v = plainHash(value)
    }
    public init(value: Value, role: TabRole, @ViewBuilder content: () -> Content) {
        c = content()
        l = SwiftUI.Label("Search", systemImage: "magnifyingglass")
        v = plainHash(value)
    }
    public init(_ k: LocalizedStringKey, systemImage: String, role: TabRole? = nil, @ViewBuilder content: () -> Content)
    where Value == Never {
        c = content()
        l = SwiftUI.Label(k, systemImage: systemImage)
        v = nil
    }
    public init(role: TabRole, @ViewBuilder content: () -> Content) where Value == Never {
        c = content()
        l = SwiftUI.Label("Search", systemImage: "magnifyingglass")
        v = nil
    }
}

extension Tab {
    public init(
        value: Value, role: TabRole? = nil, @ViewBuilder content: () -> Content, @ViewBuilder label: () -> Label
    ) {
        c = content()
        l = label()
        v = plainHash(value)
    }
}

public struct TabSection<Content: View>: _Primitive {
    let c: Content
    public init(_ k: LocalizedStringKey = "", @ViewBuilder content: () -> Content) { c = content() }
    public func _build(_ x: _BuildContext) -> [LayoutElement] { x.build(c) }
}
