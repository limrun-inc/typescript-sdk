/// Shows its view controllers as the pages of a `TabView`. It asks the data source for all of them at once.
@MainActor @preconcurrency open class UIPageViewController: UIViewController {
    public enum TransitionStyle: Int, Sendable { case pageCurl, scroll }
    public enum NavigationOrientation: Int, Sendable { case horizontal, vertical }
    public enum NavigationDirection: Int, Sendable { case forward, reverse }
    public struct OptionsKey: Hashable, RawRepresentable, Sendable {
        public let rawValue: String
        public init(rawValue: String) { self.rawValue = rawValue }
        public static let interPageSpacing = OptionsKey(rawValue: "spacing"),
            spineLocation = OptionsKey(rawValue: "spine")
    }
    open weak var dataSource: (any UIPageViewControllerDataSource)?
    open weak var delegate: (any UIPageViewControllerDelegate)?
    public let transitionStyle: TransitionStyle, navigationOrientation: NavigationOrientation
    open private(set) var viewControllers: [UIViewController]?
    private var moves = false

    public init(
        transitionStyle: TransitionStyle, navigationOrientation: NavigationOrientation,
        options: [OptionsKey: Any]? = nil
    ) {
        self.transitionStyle = transitionStyle
        self.navigationOrientation = navigationOrientation
        super.init(nibName: nil, bundle: nil)
        if transitionStyle == .pageCurl || navigationOrientation == .vertical {
            Host.warn("UIPageViewController only scrolls, and only sideways")
        }
    }
    public required init?(coder: NSCoder) { nil }

    open func setViewControllers(
        _ controllers: [UIViewController]?, direction: NavigationDirection, animated: Bool,
        completion: ((Bool) -> Void)? = nil
    ) {
        moves = animated
        viewControllers = controllers
        _viewChanged()
        completion?(true)
    }

    /// The pages around the one that shows, until there are no more or they start again.
    private func pages(around middle: UIViewController) -> [UIViewController] {
        var pages = [middle]
        func add(_ next: UIViewController?, at place: (Int) -> Int) -> Bool {
            guard let next, pages.count < 50, !pages.contains(where: { $0 === next }) else { return false }
            pages.insert(next, at: place(pages.count))
            return true
        }
        guard let dataSource else { return pages }
        while add(dataSource.pageViewController(self, viewControllerAfter: pages.last!), at: { $0 }) {}
        while add(dataSource.pageViewController(self, viewControllerBefore: pages.first!), at: { _ in 0 }) {}
        return pages
    }
    override var content: AnyView? {
        guard let current = viewControllers?.first else { return AnyView(EmptyView()) }
        let pages = pages(around: current)
        return AnyView(
            TabView(
                selection: Binding(
                    get: { ObjectIdentifier(current) },
                    set: { id in
                        guard let next = pages.first(where: { ObjectIdentifier($0) == id }) else { return }
                        self.show(next)
                    })
            ) {
                ForEach(pages, id: \.pageID) { ShownController(controller: $0).tag($0.pageID) }
            }
            .tabViewStyle(.page(indexDisplayMode: .never))
            .environment(\.movesToPages, moves))
    }
    private func show(_ page: UIViewController) {
        let before = viewControllers ?? []
        delegate?.pageViewController(self, willTransitionTo: [page])
        viewControllers = [page]
        _viewChanged()
        delegate?.pageViewController(
            self, didFinishAnimating: true, previousViewControllers: before, transitionCompleted: true)
    }
}
extension UIViewController { fileprivate var pageID: ObjectIdentifier { ObjectIdentifier(self) } }

@MainActor @preconcurrency public protocol UIPageViewControllerDataSource: NSObjectProtocol {
    func pageViewController(
        _ controller: UIPageViewController, viewControllerBefore other: UIViewController
    ) -> UIViewController?
    func pageViewController(
        _ controller: UIPageViewController, viewControllerAfter other: UIViewController
    ) -> UIViewController?
}
@MainActor @preconcurrency public protocol UIPageViewControllerDelegate: NSObjectProtocol {
    func pageViewController(_ controller: UIPageViewController, willTransitionTo others: [UIViewController])
    func pageViewController(
        _ controller: UIPageViewController, didFinishAnimating finished: Bool,
        previousViewControllers: [UIViewController], transitionCompleted completed: Bool)
}
extension UIPageViewControllerDelegate {
    public func pageViewController(_ controller: UIPageViewController, willTransitionTo others: [UIViewController]) {}
    public func pageViewController(
        _ controller: UIPageViewController, didFinishAnimating finished: Bool,
        previousViewControllers: [UIViewController], transitionCompleted completed: Bool
    ) {}
}

private struct MovesToPagesKey: EnvironmentKey { static let defaultValue = false }
extension EnvironmentValues {
    /// Whether another page slides in even if the change of the selection is not animated.
    var movesToPages: Bool {
        get { self[MovesToPagesKey.self] }
        set { self[MovesToPagesKey.self] = newValue }
    }
}
