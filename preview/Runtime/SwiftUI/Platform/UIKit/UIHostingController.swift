/// Shows SwiftUI's views in a tree of UIKit's. Specified in Specs/Platform/UIKitControllers.md.
final class HostingView: UIView {
    /// What lays out UIKit's views at the moment. Hosted views are built in its context.
    static var place: UIViewElement?

    var content: () -> AnyView {
        didSet {
            (built, told.sizes) = (nil, [:])
            _viewChanged()
        }
    }
    /// Tells the views around when the content wants another size.
    var tellsSize = false
    /// Whether the content keeps clear of the bars of the screen.
    var keepsClear = true { didSet { _viewChanged(from: oldValue, to: keepsClear) } }
    private var built: (element: LayoutElement, frame: Int)?
    /// Where it is on the screen.
    private(set) var shown = CGRect.zero
    /// What the views around know of its size, by the width they asked for.
    private var told: (sizes: [CGFloat?: CGSize], covered: EdgeInsets) = ([:], .init())

    init(_ content: @escaping () -> AnyView) {
        self.content = content
        super.init(frame: .zero)
    }
    required init?(coder: NSCoder) { nil }

    var element: LayoutElement {
        let now = Session.shared.gen
        if let built, built.frame == now { return built.element }
        // Outside of a frame there is only something to measure.
        let node = Self.place.map { $0.ctx.child(.id(number), HostingView.self).node } ?? StateNode()
        var env = currentTraits
        if let around = Self.place?.env {
            (env.colorScheme, env.dynamicTypeSize) = (around.colorScheme, around.dynamicTypeSize)
            (env.f.hSize, env.f.vSize, env.f.animation) = (around.f.hSize, around.f.vSize, around.f.animation)
            env.f.dismiss = around.f.dismiss
        }
        let element = _BuildContext(node: node, env: env).one(content())
        if Self.place != nil { built = (element, now) }
        return element
    }

    // MARK: Size

    /// How much of it the bars of the screen cover. The view is that much larger than its content.
    private var covered: EdgeInsets {
        guard keepsClear else { return EdgeInsets() }
        let i = safeAreaInsets
        return EdgeInsets(top: i.top, leading: i.left, bottom: i.bottom, trailing: i.right)
    }
    private func size(_ width: CGFloat?, _ height: CGFloat?) -> CGSize {
        let covered = covered
        let own = element.measure(
            Proposal(width: width.map { max(0, $0 - covered.w) }, height: height.map { max(0, $0 - covered.h) }))
        return CGSize(width: own.width + covered.w, height: own.height + covered.h)
    }
    override func fitting(width: CGFloat?) -> CGSize {
        // It sticks to what it said unless it was asked to follow its content.
        if told.covered != covered { told = ([:], covered) }
        let size = tellsSize ? size(width, nil) : told.sizes[width] ?? size(width, nil)
        told.sizes[width] = size
        return withOwnLengths(size)
    }
    override var intrinsicContentSize: CGSize { size(nil, nil) }
    override func sizeThatFits(_ size: CGSize) -> CGSize { self.size(size.width, size.height) }

    // MARK: Place

    /// Whether the content has another size by now than the views around were told.
    var hasNewSize: Bool {
        guard tellsSize || covered != told.covered else { return false }
        return told.sizes.contains { size($0.key, nil) != $0.value }
    }
    func arrange() {
        shown = onScreen
        let (covered, around) = (covered, SafeArea.current)
        defer { SafeArea.current = around }
        // Bars do not move around what scrolls.
        if sequence(first: self as UIView, next: \.superview).contains(where: { $0 is UIScrollView }) {
            SafeArea.current = SafeArea(container: shown, insets: .init())
        }
        let room = shown.inset(covered)
        let size = element.measure(Proposal(room.size))
        element.layout(
            CGRect(
                x: room.midX - size.width / 2, y: room.midY - size.height / 2, width: size.width, height: size.height),
            Proposal(room.size))
    }
}

public struct UIHostingControllerSizingOptions: OptionSet, Sendable {
    public let rawValue: Int
    public init(rawValue: Int) { self.rawValue = rawValue }
    public static let preferredContentSize = Self(rawValue: 1), intrinsicContentSize = Self(rawValue: 2)
}

open class UIHostingController<Content: View>: UIViewController {
    open var rootView: Content { didSet { (viewIfLoaded as? HostingView)?.content = shown } }
    private var shown: () -> AnyView {
        let view = rootView
        return { AnyView(view) }
    }
    open var sizingOptions: UIHostingControllerSizingOptions = [] {
        didSet { (viewIfLoaded as? HostingView)?.tellsSize = sizingOptions.contains(.intrinsicContentSize) }
    }
    /// The parts of the safe area that the content keeps clear of.
    open var safeAreaRegions = SafeAreaRegions.all {
        didSet { (viewIfLoaded as? HostingView)?.keepsClear = safeAreaRegions.contains(.container) }
    }
    public init(rootView: Content) {
        self.rootView = rootView
        super.init(nibName: nil, bundle: nil)
    }
    public required init?(coder: NSCoder) { nil }
    /// In a navigation controller its views are screens like SwiftUI's own, with their titles and toolbars.
    override var content: AnyView? {
        guard isInNavigation, view.subviews.isEmpty else { return nil }
        let color = view.backgroundColor.map { Color(uiColor: $0) }
        return AnyView(rootView.background { color?.ignoresSafeArea() })
    }
    open override func loadView() {
        let host = HostingView(shown)
        host.backgroundColor = .systemBackground
        host.keepsClear = safeAreaRegions.contains(.container)
        host.tellsSize = sizingOptions.contains(.intrinsicContentSize)
        view = host
    }
    open func sizeThatFits(in size: CGSize) -> CGSize { view.sizeThatFits(size) }
}
