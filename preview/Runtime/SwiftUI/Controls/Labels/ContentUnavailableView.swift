public struct ContentUnavailableView<Label: View, Description: View, Actions: View>: View {
    let l: Label, d: Description, a: Actions
    public init(
        @ViewBuilder label: () -> Label, @ViewBuilder description: () -> Description = { EmptyView() },
        @ViewBuilder actions: () -> Actions = { EmptyView() }
    ) {
        l = label()
        d = description()
        a = actions()
    }
    public var body: some View {
        VStack(spacing: 0) {
            l.labelStyle(Big()).font(.title2.bold()).padding(.bottom, 3)
            d.font(.subheadline).foregroundStyle(.secondary).padding(.bottom, 26)
            VStack(spacing: 15) { a }.font(.subheadline)
        }.multilineTextAlignment(.center).padding(.horizontal, 32).padding(.vertical, 16).frame(
            maxWidth: .infinity, maxHeight: .infinity)
    }
    struct Big: LabelStyle {
        func makeBody(configuration c: Configuration) -> some View {
            VStack(spacing: 15) {
                c.icon.font(.system(size: 48)).foregroundStyle(.secondary)
                c.title
            }
        }
    }
}

extension ContentUnavailableView where Label == SwiftUI.Label<Text, Image>, Description == Text?, Actions == EmptyView {
    public init(_ k: LocalizedStringKey, systemImage: String, description: Text? = nil) {
        l = SwiftUI.Label(k, systemImage: systemImage)
        d = description
        a = EmptyView()
    }
    @_disfavoredOverload public init<S: StringProtocol>(_ s: S, systemImage: String, description: Text? = nil) {
        l = SwiftUI.Label(s, systemImage: systemImage)
        d = description
        a = EmptyView()
    }
    @_disfavoredOverload public init(
        _ r: LocalizedStringResource, systemImage: String, description: Text? = nil
    ) {
        l = SwiftUI.Label(r, systemImage: systemImage)
        d = description
        a = EmptyView()
    }
    public static var search: Self {
        .init(
            "No Results", systemImage: "magnifyingglass", description: Text("Check the spelling or try a new search."))
    }
    public static func search(text: String) -> Self {
        .init(
            "No Results for “\(text)”", systemImage: "magnifyingglass",
            description: Text("Check the spelling or try a new search."))
    }
}
