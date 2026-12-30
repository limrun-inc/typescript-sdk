public final class LPLinkMetadata: NSObject, @unchecked Sendable {
    public var originalURL: URL?, url: URL?, title: String?, remoteVideoURL: URL?
    public var iconProvider: NSItemProvider?, imageProvider: NSItemProvider?, videoProvider: NSItemProvider?
}

/// Reads the title of a page, if its site lets other pages read it. Few do.
public final class LPMetadataProvider: NSObject, @unchecked Sendable {
    public var timeout = 30.0, shouldFetchSubresources = true
    private var work: Task<Void, Never>?
    public func startFetchingMetadata(for url: URL) async throws -> LPLinkMetadata {
        let (data, response) = try await URLSession.shared.data(from: url)
        let found = LPLinkMetadata()
        (found.originalURL, found.url) = (url, response.url ?? url)
        let page = String(decoding: data, as: UTF8.self)
        if let start = page.range(of: "<title>"),
            let end = page.range(of: "</title>", range: start.upperBound..<page.endIndex)
        {
            found.title = page[start.upperBound..<end.lowerBound].trimmingCharacters(in: .whitespacesAndNewlines)
        }
        return found
    }
    public func startFetchingMetadata(
        for url: URL, completionHandler: @escaping @Sendable (LPLinkMetadata?, (any Error)?) -> Void
    ) {
        work = Task {
            do { completionHandler(try await startFetchingMetadata(for: url), nil) } catch {
                completionHandler(nil, error)
            }
        }
    }
    public func cancel() { work?.cancel() }
}

/// The title and the site of a link on a gray card. Pictures and films of the page do not show.
@MainActor @preconcurrency open class LPLinkView: UIView {
    open var metadata: LPLinkMetadata { didSet { fill() } }
    private let title = UILabel(), site = UILabel(), icon = UIImageView(image: UIImage(systemName: "globe"))

    public init(metadata: LPLinkMetadata) {
        self.metadata = metadata
        super.init(frame: .zero)
        backgroundColor = .secondarySystemBackground
        layer.cornerRadius = 10
        clipsToBounds = true
        title.font = .systemFont(ofSize: 15, weight: .semibold)
        title.numberOfLines = 2
        site.font = .systemFont(ofSize: 13)
        site.textColor = .secondaryLabel
        icon.tintColor = .systemGray
        for part in [title, site, icon] { addSubview(part) }
        addGestureRecognizer(UITapGestureRecognizer(target: self, action: Selector("open", Self.open)))
        fill()
    }
    public convenience init(url: URL) {
        let link = LPLinkMetadata()
        (link.originalURL, link.url) = (url, url)
        self.init(metadata: link)
    }
    public required init?(coder: NSCoder) { nil }

    private func fill() {
        let host = (metadata.originalURL ?? metadata.url)?.host() ?? ""
        site.text = host.hasPrefix("www.") ? String(host.dropFirst(4)) : host
        title.text = metadata.title
        title.isHidden = metadata.title == nil
        invalidateIntrinsicContentSize()
        setNeedsLayout()
    }
    private func open() { if let url = metadata.url { OpenURLAction()(url) } }

    private var iconSide: CGFloat { title.isHidden ? 24 : 28 }
    private func textSpace(_ width: CGFloat) -> CGSize {
        CGSize(width: max(0, width - 16 - 17 - iconSide - 13), height: .infinity)
    }
    open override func sizeThatFits(_ size: CGSize) -> CGSize {
        let space = textSpace(size.width)
        let words = title.isHidden ? .zero : title.sizeThatFits(space)
        let name = site.sizeThatFits(space)
        let width = 16 + max(words.width, name.width) + 17 + iconSide + 13
        return CGSize(width: min(size.width, width), height: title.isHidden ? 59 : 19 + words.height + name.height)
    }
    open override var intrinsicContentSize: CGSize { sizeThatFits(CGSize(width: 370, height: CGFloat.infinity)) }
    open override func layoutSubviews() {
        super.layoutSubviews()
        let space = textSpace(bounds.width)
        let words = title.isHidden ? CGSize.zero : title.sizeThatFits(space)
        let name = site.sizeThatFits(space)
        let top = (bounds.height - words.height - name.height) / 2
        title.frame = CGRect(x: 16, y: top, width: space.width, height: words.height)
        site.frame = CGRect(x: 16, y: top + words.height, width: space.width, height: name.height)
        icon.frame = CGRect(
            x: bounds.width - 13 - iconSide, y: (bounds.height - iconSide) / 2, width: iconSide, height: iconSide)
    }
}
