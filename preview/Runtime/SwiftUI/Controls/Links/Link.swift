public struct Link<Label: View>: View {
    let l: Label, u: URL
    public init(destination: URL, @ViewBuilder label: () -> Label) {
        l = label()
        u = destination
    }
    @Environment(\.openURL) private var open
    public var body: some View {
        Button {
            open(u)
        } label: {
            l
        }
    }
}

extension Link where Label == Text {
    public init(_ k: LocalizedStringKey, destination: URL) { self.init(destination: destination) { Text(k) } }
    @_disfavoredOverload public init<S: StringProtocol>(_ s: S, destination: URL) {
        self.init(destination: destination) { Text(s) }
    }
}
