@MainActor @preconcurrency public protocol UINavigationControllerDelegate: AnyObject {
    func navigationController(
        _ navigationController: UINavigationController, willShow viewController: UIViewController, animated: Bool)
    func navigationController(
        _ navigationController: UINavigationController, didShow viewController: UIViewController, animated: Bool)
}
extension UINavigationControllerDelegate {
    public func navigationController(
        _ navigationController: UINavigationController, willShow viewController: UIViewController, animated: Bool
    ) {}
    public func navigationController(
        _ navigationController: UINavigationController, didShow viewController: UIViewController, animated: Bool
    ) {}
}

/// Shows its view controllers as the screens of a `NavigationStack`. Specified in Specs/Platform/UIKitNavigation.md.
@MainActor @preconcurrency open class UINavigationController: UIViewController {
    open weak var delegate: (any UINavigationControllerDelegate)?
    public let navigationBar: UINavigationBar = UINavigationBar(frame: .zero)
    public let toolbar: UIToolbar! = UIToolbar(frame: .zero)
    open var isNavigationBarHidden = false { didSet { _viewChanged() } }
    open var isToolbarHidden = true { didSet { _viewChanged() } }
    open var hidesBarsOnSwipe = false, hidesBarsOnTap = false, hidesBarsWhenKeyboardAppears = false
    /// Swiping back is not there yet.
    open private(set) lazy var interactivePopGestureRecognizer: UIGestureRecognizer? = UIGestureRecognizer()

    private var controllers: [UIViewController] = []
    /// What is on the screen, which follows `controllers` in the next moment.
    private var shown: [UIViewController] = []
    private var top: UIViewController?
    private var isOnScreen = false
    /// Those that were added and have not been shown yet.
    private var arriving: Set<UIViewController> = []
    /// Those that wanted no tab bar when they were pushed. A later wish has no effect.
    private var withoutTabs: Set<UIViewController> = []
    fileprivate func hidesTabs(below controller: UIViewController) -> Bool {
        guard !withoutTabs.isEmpty, let i = shown.firstIndex(of: controller) else { return false }
        return !withoutTabs.isDisjoint(with: shown[...i])
    }
    /// Whether the change that has not been shown yet is animated.
    private var change: Bool?
    /// Another change waits until the last one has been shown, and its controllers hear nothing before.
    private var isMoving = false
    /// What comes after the movement that runs, and which one that is.
    private var ending: (() -> Void)?
    private var movement = 0
    /// Those that know that they are in here.
    private var told: [UIViewController] = []

    public init(rootViewController root: UIViewController) {
        super.init(nibName: nil, bundle: nil)
        viewControllers = [root]
    }
    public override init(nibName: String?, bundle: Bundle?) { super.init(nibName: nibName, bundle: bundle) }
    public init(navigationBarClass: AnyClass?, toolbarClass: AnyClass?) { super.init(nibName: nil, bundle: nil) }
    public required init?(coder: NSCoder) { super.init(coder: coder) }

    open var viewControllers: [UIViewController] {
        get { controllers }
        set { setViewControllers(newValue, animated: false) }
    }
    open var topViewController: UIViewController? { controllers.last }
    open var visibleViewController: UIViewController? {
        topViewController?.presentedViewController ?? topViewController
    }

    // MARK: Changes

    open func setViewControllers(_ new: [UIViewController], animated: Bool) {
        controllers = new
        if !isMoving { tell() }
        guard isOnScreen || isMoving else { return shown = controllers }
        if change == nil, !isMoving { _later(0) { [weak self] in self?.follow() } }
        change = animated
    }
    /// Tells controllers that they come or go.
    private func tell() {
        let old = told
        told = controllers
        for controller in old where !controllers.contains(controller) {
            controller.willMove(toParent: nil)
            arriving.remove(controller)
            // The one on the screen stays until the next one is there.
            if controller !== top { controller.removeFromParent() }
        }
        for controller in controllers where controller.parent !== self {
            addChild(controller)
            arriving.insert(controller)
            if controller.hidesBottomBarWhenPushed { withoutTabs.insert(controller) }
        }
        withoutTabs.formIntersection(controllers)
    }
    open func pushViewController(_ controller: UIViewController, animated: Bool) {
        setViewControllers(controllers + [controller], animated: animated)
    }
    @discardableResult open func popViewController(animated: Bool) -> UIViewController? {
        guard controllers.count > 1 else { return nil }
        return pop(to: controllers.count - 1, animated).first
    }
    @discardableResult open func popToViewController(
        _ controller: UIViewController, animated: Bool
    ) -> [UIViewController]? {
        controllers.firstIndex { $0 === controller }.map { pop(to: $0 + 1, animated) }
    }
    @discardableResult open func popToRootViewController(animated: Bool) -> [UIViewController]? {
        pop(to: 1, animated)
    }
    private func pop(to count: Int, _ animated: Bool) -> [UIViewController] {
        let gone = Array(controllers.dropFirst(count))
        if !gone.isEmpty { setViewControllers(Array(controllers.prefix(count)), animated: animated) }
        return gone
    }
    open override func show(_ controller: UIViewController, sender: Any?) {
        pushViewController(controller, animated: true)
    }
    open func setNavigationBarHidden(_ hidden: Bool, animated: Bool) {
        withAnimation(animated ? .nav : nil) { isNavigationBarHidden = hidden }
    }
    open func setToolbarHidden(_ hidden: Bool, animated: Bool) {
        withAnimation(animated ? .nav : nil) { isToolbarHidden = hidden }
    }

    // MARK: What the controllers hear

    /// Brings to the screen what was changed.
    private func follow() {
        guard !isMoving, let animated = change else { return }
        change = nil
        // What anybody changes while they hear of this comes afterwards.
        isMoving = true
        tell()
        let stack = told
        let (old, new) = (top, stack.last)
        guard isOnScreen, old !== new else {
            shown = stack
            _invalidate()
            return settle()
        }
        new?.loadViewIfNeeded()
        old?.isMovingFromParent = old.map { !stack.contains($0) } ?? false
        old?.disappear(animated)
        if let new { begin(new, animated) }
        top = new
        withAnimation(animated ? .nav : nil) {
            shown = stack
            _invalidate()
        }
        movement += 1
        ending = { [self] in
            defer { settle() }
            old?.disappeared(animated)
            if let old, old.isMovingFromParent {
                old.isMovingFromParent = false
                old.removeFromParent()
            }
            guard let new, top === new else { return }
            new.appeared(animated)
            finish(new)
            delegate?.navigationController(self, didShow: new, animated: animated)
        }
        let done = { [self, movement] in if movement == self.movement { end() } }
        if animated {
            withAnimation(.nav, {}, completion: done)
        } else {
            Session.shared.afterCommit.append(done)
        }
    }
    private func end() {
        let last = ending
        ending = nil
        last?()
    }
    private func settle() {
        isMoving = false
        follow()
    }
    private func begin(_ new: UIViewController, _ animated: Bool) {
        new.isMovingToParent = arriving.contains(new)
        new.appear(animated)
        delegate?.navigationController(self, willShow: new, animated: animated)
    }
    private func finish(_ new: UIViewController) {
        new.isMovingToParent = false
        if arriving.remove(new) != nil { new.didMove(toParent: self) }
    }
    override var isNavigation: Bool { true }
    override func isShown(_ on: Bool) {
        super.isShown(on)
        guard on != isOnScreen else { return }
        isOnScreen = on
        guard on else {
            top?.disappear(false)
            top?.disappeared(false)
            top = nil
            // Off the screen, a movement is over at once.
            return end()
        }
        tell()
        shown = controllers
        top = controllers.last
        guard let top else { return }
        top.loadViewIfNeeded()
        begin(top, false)
        delegate?.navigationController(self, didShow: top, animated: false)
        Session.shared.afterCommit.append { [self] in
            guard self.top === top else { return }
            top.appeared(false)
            finish(top)
        }
    }

    // MARK: Views

    fileprivate struct Screen: Hashable { let controller: UIViewController }
    private var path: Binding<[Screen]> {
        Binding {
            self.shown.dropFirst().map(Screen.init)
        } set: { path in
            // The back button took some away.
            self.setViewControllers(self.controllers.prefix(1) + path.map(\.controller), animated: true)
            self.follow()
        }
    }
    override var content: AnyView? {
        AnyView(
            ClearOfScreenEdges(
                content: NavigationStack(path: path) {
                    Group {
                        if let root = shown.first { page(root) }
                    }
                    .navigationDestination(for: Screen.self) { self.page($0.controller) }
                }))
    }
    private func page(_ controller: UIViewController) -> some View {
        NavigationPage(navigation: self, controller: controller).id(ObjectIdentifier(controller))
    }
    open override var tabBarItem: UITabBarItem! {
        get { ownTabBarItem ?? controllers.first?.tabBarItem ?? super.tabBarItem }
        set { ownTabBarItem = newValue }
    }
    private var ownTabBarItem: UITabBarItem?
}

extension UIViewController {
    /// Nil in SwiftUI's own stacks.
    public var navigationController: UINavigationController? {
        parent as? UINavigationController ?? parent?.navigationController
    }
}

/// One view controller with what its navigation item puts into the bars.
private struct NavigationPage: View {
    let navigation: UINavigationController, controller: UIViewController
    private var item: UINavigationItem { controller.navigationItem }

    var body: some View {
        page.nav { info, context in
            // Views of SwiftUI in a hosting controller may have said something themselves.
            if let title = item.title { info.title = Text(verbatim: title) }
            if let subtitle = item.subtitle { info.subtitle = Text(verbatim: subtitle) }
            if info.title == nil {
                info.title = Text(verbatim: "")
                info.inline = true
            }
            if !navigation.navigationBar.prefersLargeTitles {
                info.inline = true
            } else {
                switch item.largeTitleDisplayMode {
                case .always: info.inline = false
                case .never, .inline: info.inline = true
                case .automatic: break
                }
            }
            let hasItems = !(item.leftBarButtonItems ?? []).isEmpty
            if item.hidesBackButton || hasItems && !item.leftItemsSupplementBackButton { info.backHidden = true }
            if navigation.isNavigationBarHidden { info.barHidden = true }
            if navigation.hidesTabs(below: controller) { info.tabHidden = true }
            if let search = item.searchController { add(search, to: info) }
            let bars = NavInfoBox(n: info)
            if let view = item.titleView {
                ToolbarItem(placement: .principal) { ShownView(view: view) }._items(
                    context.child(.at(0), Self.self), bars)
            }
            BarButtons(items: item.leftBarButtonItems ?? [], placement: .topBarLeading, bar: navigation.navigationBar)
                ._items(context.child(.at(1), Self.self), bars)
            // The first one is at the edge.
            BarButtons(
                items: (item.rightBarButtonItems ?? []).reversed(), placement: .topBarTrailing,
                bar: navigation.navigationBar
            )._items(context.child(.at(2), Self.self), bars)
            if !navigation.isToolbarHidden {
                BarButtons(items: controller.toolbarItems ?? [], placement: .bottomBar, bar: navigation.toolbar)
                    ._items(context.child(.at(3), Self.self), bars)
            }
        }
    }
    @ViewBuilder private var page: some View {
        if !controller.isViewLoaded {
            // Pushed below another one, and not seen yet.
            Color.clear
        } else if controller.content != nil {
            ShownController(controller: controller)
        } else {
            ShownController(controller: controller).ignoresSafeArea()
        }
    }
    private func add(_ search: UISearchController, to info: NavInfo) {
        info.search = Search(
            text: Binding(get: { search.searchBar.text ?? "" }, set: search.type),
            prompt: search.searchBar.placeholder ?? "Search",
            shown: Binding(get: { search.isActive }, set: { $0 ? search.isActive = true : search.cancel() }),
            placement: item.preferredSearchBarPlacement == .stacked ? .navigationBarDrawer : .automatic)
        info.searchSubmitted.append { search.searchBar.delegate?.searchBarSearchButtonClicked(search.searchBar) }
    }
}

/// The items of a bar. Icons beside each other share their glass, texts do not.
private struct BarButtons: ToolbarContent {
    let items: [UIBarButtonItem], placement: ToolbarItemPlacement, bar: UIView
    var body: Never { fatalError() }
    func _items(_ c: _BuildContext, _ box: NavInfoBox) {
        for (i, item) in items.enumerated() where !item.isHidden {
            let context = c.child(.id(ObjectIdentifier(item)), Self.self)
            func space(_ make: @escaping (_BuildContext) -> [LayoutElement] = { _ in [] }) {
                box.n.items.append(BarItem(placement: placement, context: context, make: make, isSpacer: true))
            }
            switch item.system {
            case .flexibleSpace: space { placement.k == .bottom ? $0.build(Spacer()) : [] }
            case .fixedSpace: space()
            default:
                let isAlone = item.customView != nil || !item.hasIcon || !item.sharesBackground
                if isAlone { space() }
                let button = BarButton(item: item, tint: item.tintColor ?? bar.ownTint)
                box.n.items.append(
                    BarItem(
                        placement: placement, context: context, make: { $0.build(button) },
                        hasGlass: !item.hidesSharedBackground))
                if isAlone, i < items.count - 1 { space() }
            }
        }
    }
}
private struct BarButton: View {
    let item: UIBarButtonItem, tint: UIColor?
    var body: some View {
        if let view = item.customView {
            ShownView(view: view)
        } else {
            Group {
                if let menu = item.menu {
                    Menu(primary: item.primaryAction == nil && item.action == nil ? nil : item.press) {
                        MenuContent(elements: menu.children)
                    } label: {
                        label
                    }
                } else if item.style == .prominent {
                    Button {
                        item.press()
                    } label: {
                        label
                    }.buttonStyle(.glassProminent)
                } else {
                    Button {
                        item.press()
                    } label: {
                        label
                    }
                }
            }
            .disabled(!item.isEnabled)
            .tint(tint.map { Color(uiColor: $0) })
        }
    }
    @ViewBuilder private var label: some View {
        if let image = item.image.map({ Image(uiImage: $0) }) ?? item.symbol.map({ Image(systemName: $0) }) {
            Label {
                Text(verbatim: item.text)
            } icon: {
                image
            }
        } else {
            Text(verbatim: item.text)
        }
    }
}

/// The entries of a menu of UIKit.
struct MenuContent: View {
    let elements: [UIMenuElement]
    var body: some View {
        ForEach(Array(elements.enumerated()), id: \.offset) { _, element in
            if let action = element as? UIAction, !action.attributes.contains(.hidden) {
                Built { c in
                    guard let scope = c.env.f.menu else { return [] }
                    return c.build(
                        MenuRow(
                            scope: scope, role: action.attributes.contains(.destructive) ? .destructive : nil,
                            action: { action.handler(action) }, label: Self.label(action), check: action.state == .on
                        ).disabled(action.attributes.contains(.disabled)))
                }
            } else if let menu = element as? UIMenu {
                if menu.options.contains(.displayInline) {
                    AnyView(Section { MenuContent(elements: menu.children) })
                } else {
                    AnyView(
                        Menu {
                            MenuContent(elements: menu.children)
                        } label: {
                            Self.label(menu)
                        })
                }
            }
        }
    }
    @ViewBuilder private static func label(_ element: UIMenuElement) -> some View {
        if let image = element.image {
            Label {
                Text(verbatim: element.title)
            } icon: {
                Image(uiImage: image)
            }
        } else {
            Text(verbatim: element.title)
        }
    }
}

/// A view of UIKit that somebody else made, as large as it wants to be, or else as it is.
private struct ShownView: UIViewRepresentable {
    let view: UIView
    func makeUIView(context: Context) -> UIView { view }
    func updateUIView(_ view: UIView, context: Context) {}
    func sizeThatFits(_ proposal: ProposedViewSize, uiView: UIView, context: Context) -> CGSize? {
        let own = view.systemLayoutSizeFitting(UIView.layoutFittingCompressedSize)
        return own.width > 0 && own.height > 0 ? own : view.bounds.size
    }
}
