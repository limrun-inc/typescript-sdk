public struct ShareLink<Label: View>: View {
    let s: String, l: Label
    public var body: some View {
        Button {
            Host.call("share", s)
        } label: {
            l
        }
    }
}

extension ShareLink where Label == SwiftUI.Label<Text, Image> {
    public init(item: URL, subject: Text? = nil, message: Text? = nil) {
        s = item.absoluteString
        l = SwiftUI.Label("Share…", systemImage: "square.and.arrow.up")
    }
    public init(item: String, subject: Text? = nil, message: Text? = nil) {
        s = item
        l = SwiftUI.Label("Share…", systemImage: "square.and.arrow.up")
    }
    public init(_ k: LocalizedStringKey, item: String) {
        s = item
        l = SwiftUI.Label(k, systemImage: "square.and.arrow.up")
    }
    public init(_ k: LocalizedStringKey, item: URL) {
        s = item.absoluteString
        l = SwiftUI.Label(k, systemImage: "square.and.arrow.up")
    }
}

/// What the share sheet shows of an item. The browser has a sheet of its own, which takes only text.
public struct SharePreview<Image, Icon> {
    let title: String
    public init(_ title: LocalizedStringKey, image: Image, icon: Icon) { self.title = title.plain }
    @_disfavoredOverload public init<S: StringProtocol>(_ title: S, image: Image, icon: Icon) {
        self.title = String(title)
    }
}
extension SharePreview where Icon == Never {
    public init(_ title: LocalizedStringKey, image: Image) { self.title = title.plain }
    @_disfavoredOverload public init<S: StringProtocol>(_ title: S, image: Image) { self.title = String(title) }
}
extension SharePreview where Image == Never {
    public init(_ title: LocalizedStringKey, icon: Icon) { self.title = title.plain }
    @_disfavoredOverload public init<S: StringProtocol>(_ title: S, icon: Icon) { self.title = String(title) }
}
extension SharePreview where Image == Never, Icon == Never {
    public init(_ title: LocalizedStringKey) { self.title = title.plain }
    @_disfavoredOverload public init<S: StringProtocol>(_ title: S) { self.title = String(title) }
}

extension ShareLink {
    private static func text<I: Transferable>(_ item: I, _ title: String) -> String {
        (item as? URL)?.absoluteString ?? item as? String ?? title
    }
    public init<I: Transferable, P, C>(
        item: I, subject: Text? = nil, message: Text? = nil, preview: SharePreview<P, C>,
        @ViewBuilder label: () -> Label
    ) {
        s = Self.text(item, preview.title)
        l = label()
    }
    public init<I: Transferable, P, C>(
        item: I, subject: Text? = nil, message: Text? = nil, preview: SharePreview<P, C>
    ) where Label == SwiftUI.Label<Text, Image> {
        s = Self.text(item, preview.title)
        l = SwiftUI.Label("Share…", systemImage: "square.and.arrow.up")
    }
    public init<I: Transferable, P, C>(
        _ k: LocalizedStringKey, item: I, subject: Text? = nil, message: Text? = nil, preview: SharePreview<P, C>
    ) where Label == SwiftUI.Label<Text, Image> {
        s = Self.text(item, preview.title)
        l = SwiftUI.Label(k, systemImage: "square.and.arrow.up")
    }
}

extension ShareLink {
    public init(item: URL, @ViewBuilder label: () -> Label) {
        s = item.absoluteString
        l = label()
    }
    public init(item: String, @ViewBuilder label: () -> Label) {
        s = item
        l = label()
    }
}
