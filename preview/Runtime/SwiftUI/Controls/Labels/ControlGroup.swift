public struct ControlGroup<Content: View>: View {
    let c: Content
    public init(@ViewBuilder content: () -> Content) { c = content() }
    public var body: some View {
        Built { x in
            if x.env.f.menu != nil || x.env.f.toolbar { return x.build(HStack(spacing: 8) { c }) }
            return x.build(
                HStack(spacing: 0) { c.buttonStyle(Part()) }.background(Color.fill3, in: Capsule()), 1)
        }
    }
    /// All parts are equally wide.
    private struct Part: ButtonStyle {
        func makeBody(configuration c: Configuration) -> some View {
            c.label.font(.footnote).lineLimit(1).padding(.horizontal, 11)
                .frame(maxWidth: .infinity, minHeight: 31).opacity(c.isPressed ? 0.4 : 1)
        }
    }
}
