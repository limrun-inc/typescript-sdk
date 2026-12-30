/// A tip on a card in the page.
public struct TipView<Content: Tip>: View {
    let tip: Content?, perform: (Tips.Action) -> Void
    public init(_ tip: Content?, arrowEdge: Edge? = nil, action: @escaping (Tips.Action) -> Void = { _ in }) {
        (self.tip, perform) = (tip, action)
    }
    public var body: some View {
        if let tip, tip.shouldDisplay {
            HStack(alignment: .top, spacing: 12) {
                if let image = tip.image {
                    image.font(.system(size: 30)).foregroundStyle(.tint).frame(width: 40)
                }
                VStack(alignment: .leading, spacing: 4) {
                    tip.title.font(.headline)
                    if let message = tip.message { message.font(.subheadline).foregroundStyle(.secondary) }
                    ForEach(tip.actions) { action in
                        Divider()
                        Button {
                            action.handler()
                            perform(action)
                        } label: {
                            action.label
                        }
                    }
                }
                Spacer(minLength: 0)
                Button {
                    withAnimation { tip.invalidate(reason: .tipClosed) }
                } label: {
                    Image(systemName: "xmark").font(.system(size: 13, weight: .semibold)).foregroundStyle(.secondary)
                }
                .accessibilityLabel("Close")
            }
            .padding(16)
            .background(Color(uiColor: .secondarySystemBackground), in: .rect(cornerRadius: 14))
        }
    }
}
