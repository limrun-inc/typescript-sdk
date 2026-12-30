/// Rows that open to show the ones below them.
public struct OutlineGroup<Data: RandomAccessCollection, ID: Hashable, Content: View>: View {
    let data: Data, id: KeyPath<Data.Element, ID>, children: KeyPath<Data.Element, Data?>
    let content: (Data.Element) -> Content

    public init(
        _ data: Data, id: KeyPath<Data.Element, ID>, children: KeyPath<Data.Element, Data?>,
        @ViewBuilder content: @escaping (Data.Element) -> Content
    ) {
        self.data = data
        self.id = id
        self.children = children
        self.content = content
    }

    public var body: some View {
        ForEach(data, id: id) { element in
            if let below = element[keyPath: children] {
                DisclosureGroup {
                    // Its own type cannot be part of the type of its body.
                    AnyView(OutlineGroup(below, id: id, children: children, content: content))
                } label: {
                    content(element)
                }
            } else {
                content(element)
            }
        }
    }
}
extension OutlineGroup where Data.Element: Identifiable, ID == Data.Element.ID {
    public init(
        _ data: Data, children: KeyPath<Data.Element, Data?>,
        @ViewBuilder content: @escaping (Data.Element) -> Content
    ) { self.init(data, id: \.id, children: children, content: content) }
}
