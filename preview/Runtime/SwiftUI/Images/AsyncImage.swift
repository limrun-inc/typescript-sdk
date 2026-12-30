public enum AsyncImagePhase {
    case empty, success(Image), failure(any Error)
    public var image: Image? { if case .success(let i) = self { i } else { nil } }
    public var error: (any Error)? { if case .failure(let e) = self { e } else { nil } }
}

public struct AsyncImage<Content: View>: View {
    let url: URL?, content: (AsyncImagePhase) -> Content
    @State private var phase = AsyncImagePhase.empty
    public init(
        url: URL?, scale: CGFloat = 1, transaction: Transaction = Transaction(),
        @ViewBuilder content: @escaping (AsyncImagePhase) -> Content
    ) {
        self.url = url
        self.content = content
    }
    public init<I: View, P: View>(
        url: URL?, scale: CGFloat = 1, @ViewBuilder content: @escaping (Image) -> I,
        @ViewBuilder placeholder: @escaping () -> P
    ) where Content == _ConditionalContent<I, P> {
        self.url = url
        self.content = { p in
            if let i = p.image { return ViewBuilder.buildEither(first: content(i)) }
            return ViewBuilder.buildEither(second: placeholder())
        }
    }
    public init(url: URL?, scale: CGFloat = 1) where Content == _ConditionalContent<Image, Color> {
        self.url = url
        self.content = { p in
            if let i = p.image { return ViewBuilder.buildEither(first: i) }
            return ViewBuilder.buildEither(second: Color.fill3)
        }
    }
    public var body: some View {
        content(phase).task(id: url) {
            guard let url else { return }
            do {
                let s = try await BrowserFetch.imageSize(url.absoluteString)
                phase = .success(Image(src: .url(url.absoluteString.replacingOccurrences(of: ")", with: "%29"), s)))
            } catch { phase = .failure(error) }
        }
    }
}
