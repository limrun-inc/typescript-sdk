public struct GroupBox<Label: View, Content: View>: View {
    let l: Label, c: Content
    public init(@ViewBuilder content: () -> Content, @ViewBuilder label: () -> Label) {
        l = label()
        c = content()
    }
    public var body: some View {
        VStack {
            if !(l is EmptyView) { l.font(.headline).frame(maxWidth: .infinity, alignment: .leading) }
            c
        }.padding(16).background(Color(0xF2F2F7, 0x1C1C1E), in: RoundedRectangle(cornerRadius: 8))
    }
}

extension GroupBox where Label == EmptyView {
    public init(@ViewBuilder content: () -> Content) {
        l = EmptyView()
        c = content()
    }
}

extension GroupBox where Label == Text {
    public init(_ k: LocalizedStringKey, @ViewBuilder content: () -> Content) {
        l = Text(k)
        c = content()
    }
}

extension GroupBox where Label == SwiftUI.Label<Text, Image> {
    public init(label: Label, @ViewBuilder content: () -> Content) {
        l = label
        c = content()
    }
}
