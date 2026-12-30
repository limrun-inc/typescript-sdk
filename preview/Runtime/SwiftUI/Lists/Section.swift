final class SectionElement: LayoutElement {
    var header: LayoutElement?, footer: LayoutElement?, rows: [LayoutElement] = []
    init(_ c: _BuildContext, _ h: LayoutElement?, _ r: [LayoutElement], _ f: LayoutElement?) {
        header = h
        rows = r
        footer = f
        super.init(c)
        kids = [h, f].compactMap { $0 } + r
    }
}

public struct Section<Parent: View, Content: View, Footer: View>: _Primitive {
    let h: Parent, c: Content, f: Footer
    var open: Binding<Bool>?
    public init(
        @ViewBuilder content: () -> Content, @ViewBuilder header: () -> Parent, @ViewBuilder footer: () -> Footer
    ) {
        h = header()
        c = content()
        f = footer()
    }
    public func _build(_ x: _BuildContext) -> [LayoutElement] {
        let up = x.env.f.inList && x.env.f.menu == nil
        func opt<V: View>(_ v: V, _ i: Int, _ g: @escaping (inout EnvironmentValues) -> Void) -> LayoutElement? {
            let e = x.build(v, i) {
                if up { g(&$0) }
                $0.f.inRow = false
                $0.f.inList = false
            }
            return e.isEmpty
                ? nil : e.count == 1 ? e[0] : StackElement(x, .vertical, h: .leading, spacing: 4, e, slot: 10 + i)
        }
        let plain = x.env.f.listStyle == .plain
        let head = opt(h, 1) {
            $0.f.font = .headline
            $0.f.foreground = .color(plain ? Color.primary.rgba($0) : Color.secondary.rgba($0))
        }
        let foot = opt(f, 2) {
            $0.f.font = .footnote
            $0.f.foreground = .color(Color.secondary.rgba($0))
        }
        let rows = open?.wrappedValue == false ? [] : x.build(c) { $0.f.inSection = true }
        if x.env.f.inList { return [SectionElement(x, head, rows, foot)] }
        head?.traits.sectionPart = (x.node.id, .header)
        for row in rows { row.traits.sectionPart = (x.node.id, .content) }
        foot?.traits.sectionPart = (x.node.id, .footer)
        return (head.map { [$0] } ?? []) + rows + (foot.map { [$0] } ?? [])
    }
}

extension Section where Footer == EmptyView {
    public init(@ViewBuilder content: () -> Content, @ViewBuilder header: () -> Parent) {
        h = header()
        c = content()
        f = EmptyView()
    }
    public init(header: Parent, @ViewBuilder content: () -> Content) {
        h = header
        c = content()
        f = EmptyView()
    }
}

extension Section where Parent == EmptyView {
    public init(@ViewBuilder content: () -> Content, @ViewBuilder footer: () -> Footer) {
        h = EmptyView()
        c = content()
        f = footer()
    }
    public init(footer: Footer, @ViewBuilder content: () -> Content) {
        h = EmptyView()
        c = content()
        f = footer
    }
}

extension Section where Parent == EmptyView, Footer == EmptyView {
    public init(@ViewBuilder content: () -> Content) {
        h = EmptyView()
        c = content()
        f = EmptyView()
    }
}

extension Section where Parent == Text, Footer == EmptyView {
    public init(_ k: LocalizedStringKey, @ViewBuilder content: () -> Content) {
        h = Text(k)
        c = content()
        f = EmptyView()
    }
    @_disfavoredOverload public init<S: StringProtocol>(_ s: S, @ViewBuilder content: () -> Content) {
        h = Text(s)
        c = content()
        f = EmptyView()
    }
    public init(_ k: LocalizedStringKey, isExpanded: Binding<Bool>, @ViewBuilder content: () -> Content) {
        h = Text(k)
        c = content()
        f = EmptyView()
        open = isExpanded
    }
}

extension Section {
    public init(header: Parent, footer: Footer, @ViewBuilder content: () -> Content) {
        h = header
        c = content()
        f = footer
    }
}
