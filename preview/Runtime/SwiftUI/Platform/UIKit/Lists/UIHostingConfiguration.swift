/// Fills a cell with SwiftUI's views.
public struct UIHostingConfiguration<Content: View, Background: View>: UIContentConfiguration {
    let content: Content, ground: Background
    var insets: [Edge: CGFloat] = [:], least: (width: CGFloat?, height: CGFloat?) = (nil, nil)

    /// Sets the space next to the content on some edges. Others keep that of the list.
    public func margins(_ edges: Edge.Set = .all, _ length: CGFloat) -> Self {
        var new = self
        for (edge, one) in [(Edge.top, Edge.Set.top), (.leading, .leading), (.bottom, .bottom), (.trailing, .trailing)]
        where edges.contains(one) { new.insets[edge] = length }
        return new
    }
    public func margins(_ edges: Edge.Set = .all, _ i: EdgeInsets) -> Self {
        margins(edges.intersection(.top), i.top).margins(edges.intersection(.leading), i.leading)
            .margins(edges.intersection(.bottom), i.bottom).margins(edges.intersection(.trailing), i.trailing)
    }
    public func minSize(width: CGFloat? = nil, height: CGFloat? = nil) -> Self {
        var new = self
        new.least = (width, height)
        return new
    }
    public func background<B: View>(@ViewBuilder _ content: () -> B) -> UIHostingConfiguration<Content, B> {
        UIHostingConfiguration<Content, B>(content: self.content, ground: content(), insets: insets, least: least)
    }
    public func background<S: ShapeStyle>(_ style: S) -> UIHostingConfiguration<Content, some View> {
        background { Rectangle().fill(style) }
    }
    func view(sides: CGFloat) -> AnyView {
        AnyView(
            content
                .padding(.leading, insets[.leading] ?? sides).padding(.trailing, insets[.trailing] ?? sides)
                .padding(.top, insets[.top] ?? 15.5).padding(.bottom, insets[.bottom] ?? 15.5)
                .frame(minWidth: least.width, maxWidth: .infinity, minHeight: least.height, alignment: .leading)
                .frame(maxHeight: .infinity).background { ground })
    }
    public func makeContentView() -> any UIView & UIContentView { HostedContentView(self) }
}
extension UIHostingConfiguration where Background == EmptyView {
    public init(@ViewBuilder content: () -> Content) { self.init(content: content(), ground: EmptyView()) }
}
@MainActor protocol HostedConfiguration { func view(sides: CGFloat) -> AnyView }
extension UIHostingConfiguration: HostedConfiguration {}

final class HostedContentView: UIView, UIContentView {
    private let host = HostingView { AnyView(EmptyView()) }
    var sides: CGFloat = 16 { didSet { if sides != oldValue { fill() } } }
    var configuration: any UIContentConfiguration { didSet { fill() } }
    init(_ configuration: any UIContentConfiguration) {
        self.configuration = configuration
        super.init(frame: .zero)
        // Cells grow with what is in them.
        host.tellsSize = true
        addSubview(host)
        fill()
    }
    required init?(coder: NSCoder) { nil }
    private func fill() {
        guard let hosted = configuration as? any HostedConfiguration else { return }
        let view = hosted.view(sides: sides)
        host.content = { view }
        insideChanged()
    }
    override func fitting(width: CGFloat?) -> CGSize {
        let size = host.fitting(width: width)
        return CGSize(width: size.width, height: (size.height * 3).rounded(.up) / 3)
    }
    override var intrinsicContentSize: CGSize { fitting(width: nil) }
    override func layoutSubviews() {
        super.layoutSubviews()
        host.frame = bounds
    }
}
