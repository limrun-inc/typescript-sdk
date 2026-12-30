public struct DisclosureGroup<Label: View, Content: View>: View {
    let l: Label, c: () -> Content, b: Binding<Bool>?
    @State private var on = false
    public init(@ViewBuilder content: @escaping () -> Content, @ViewBuilder label: () -> Label) {
        l = label()
        c = content
        b = nil
    }
    public init(
        isExpanded: Binding<Bool>, @ViewBuilder content: @escaping () -> Content, @ViewBuilder label: () -> Label
    ) {
        l = label()
        c = content
        b = isExpanded
    }
    /// In a list the arrow has the tint, elsewhere the title has it.
    private func head(inRow: Bool) -> some View {
        let s = b ?? $on
        return Tappable(fillsRow: true, { withAnimation(.snappy) { s.wrappedValue.toggle() } }) {
            HStack {
                l.foregroundStyle(inRow ? AnyShapeStyle(.primary) : AnyShapeStyle(.tint))
                Spacer()
                Image(systemName: "chevron.right").font(.system(size: 12, weight: .bold, with: .body))
                    .foregroundStyle(inRow ? AnyShapeStyle(.tint) : AnyShapeStyle(.primary))
                    .rotationEffect(.degrees(s.wrappedValue ? 90 : 0))
            }.padding(.vertical, inRow ? 0 : 4)
        }
    }
    public var body: some View {
        let open = (b ?? $on).wrappedValue
        Built { x in
            x.env.f.inRow || x.env.f.inList
                ? x.build(head(inRow: true)) + (open ? x.build(c(), 1) : [])
                : x.build(
                    VStack(spacing: 0) {
                        head(inRow: false)
                        if open { VStack { c() } }
                    }, 2)
        }
    }
}

extension DisclosureGroup where Label == Text {
    public init(_ k: LocalizedStringKey, @ViewBuilder content: @escaping () -> Content) {
        self.init(content: content) { Text(k) }
    }
    public init(_ k: LocalizedStringKey, isExpanded: Binding<Bool>, @ViewBuilder content: @escaping () -> Content) {
        self.init(isExpanded: isExpanded, content: content) { Text(k) }
    }
}
