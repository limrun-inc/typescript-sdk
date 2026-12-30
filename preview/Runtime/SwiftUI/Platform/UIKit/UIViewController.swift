/// The base of view controllers. It has a view, and the calls that tell it about its life. What it adds itself is not
/// shown yet.
@MainActor @preconcurrency open class UIViewController: UIResponder {
    public enum PresentationStyle: Int, Sendable {
        case fullScreen, pageSheet, formSheet, currentContext, custom, overFullScreen, overCurrentContext, popover
        case automatic = -2
    }
    private var loaded: UIView?
    open var view: UIView! {
        get {
            loadViewIfNeeded()
            return loaded
        }
        set {
            loaded = newValue
            loaded?.controller = self
        }
    }
    public var isViewLoaded: Bool { loaded != nil }
    public var viewIfLoaded: UIView? { loaded }
    open var overrideUserInterfaceStyle: UIUserInterfaceStyle {
        get { view.overrideUserInterfaceStyle }
        set { view.overrideUserInterfaceStyle = newValue }
    }
    /// Those that others presented, from the bottom to the top.
    private(set) static var presented: [UIViewController] = []
    open private(set) weak var presentedViewController: UIViewController?
    open private(set) weak var presentingViewController: UIViewController?
    open private(set) lazy var presentationController: UIPresentationController? = UIPopoverPresentationController(
        presentedViewController: self, presenting: presentingViewController)
    open var popoverPresentationController: UIPopoverPresentationController? {
        presentationController as? UIPopoverPresentationController
    }
    open var isModalInPresentation = false
    /// Whether the browser shows it, so that the app has nothing to show itself.
    var isShownByBrowser: Bool { false }
    open var isBeingDismissed: Bool { false }
    open var isBeingPresented: Bool { false }
    open func setNeedsUpdateOfSupportedInterfaceOrientations() {}
    open var title: String? {
        didSet {
            navigationItem.title = title
            tabBarItem.title = title
        }
    }
    /// What it tells the bars of a navigation controller around it.
    open private(set) lazy var navigationItem = {
        let item = UINavigationItem()
        item.title = title
        return item
    }()
    open var toolbarItems: [UIBarButtonItem]? { didSet { _viewChanged() } }
    open func setToolbarItems(_ items: [UIBarButtonItem]?, animated: Bool) { toolbarItems = items }
    open var hidesBottomBarWhenPushed = false
    /// Nothing can take part in a transition, so there never seems to be one.
    open var transitionCoordinator: AnyObject? { nil }
    /// Whether it comes to the screen for the first time, or leaves it for good.
    open internal(set) var isMovingToParent = false, isMovingFromParent = false
    open var isEditing = false
    open func setEditing(_ editing: Bool, animated: Bool) {
        isEditing = editing
        nameEditButton()
    }
    /// Says "Edit" or "Done", and turns editing on and off.
    open private(set) lazy var editButtonItem: UIBarButtonItem = {
        let button = UIBarButtonItem(systemItem: .edit)
        button.primaryAction = UIAction { [weak self] _ in
            guard let self else { return }
            setEditing(!isEditing, animated: true)
        }
        editButton = button
        nameEditButton()
        return button
    }()
    private weak var editButton: UIBarButtonItem?
    private func nameEditButton() {
        editButton?.title = isEditing ? "Done" : "Edit"
        editButton?.style = isEditing ? .prominent : .plain
    }
    open lazy var tabBarItem: UITabBarItem! = UITabBarItem(title: title, image: nil)
    open var modalPresentationStyle = PresentationStyle.automatic
    open private(set) var children: [UIViewController] = []
    open private(set) weak var parent: UIViewController?
    /// The tab bar controller that shows it.
    weak var tabs: UIViewController?
    open var preferredContentSize = CGSize.zero
    /// Closes the sheet that the view controller is in.
    var close: (() -> Void)?

    public init(nibName: String?, bundle: Bundle?) { super.init() }
    public convenience override init() { self.init(nibName: nil, bundle: nil) }
    public required init?(coder: NSCoder) { super.init() }

    open func loadView() { view = UIView() }
    public func loadViewIfNeeded() {
        guard loaded == nil else { return }
        loadView()
        viewDidLoad()
    }
    open func viewDidLoad() {}
    /// The view came to the screen, or left it.
    func isShown(_ on: Bool) {
        // A navigation controller knows more: it tells its controllers itself.
        if isInNavigation { return }
        // Those inside have views of their own, which tell them.
        if on, begins(.appearing) {
            viewWillAppear(false)
            Session.shared.afterCommit.append { [weak self] in
                if let self, ends(.appearing) { viewDidAppear(false) }
            }
            _invalidate()
        } else if !on, begins(.disappearing) {
            viewWillDisappear(false)
            if ends(.disappearing) { viewDidDisappear(false) }
        }
    }
    /// Whether it is a screen of a navigation controller.
    var isInNavigation: Bool { parent?.isNavigation ?? false }
    var isNavigation: Bool { false }
    /// What it was told last. Its view and a navigation controller further out may both tell it.
    private enum Presence { case hidden, appearing, shown, disappearing }
    private var presence = Presence.hidden
    private func begins(_ new: Presence) -> Bool {
        let isUp = presence == .appearing || presence == .shown
        guard isUp != (new == .appearing) else { return false }
        presence = new
        return true
    }
    private func ends(_ step: Presence) -> Bool {
        guard presence == step else { return false }
        presence = step == .appearing ? .shown : .hidden
        return true
    }
    private var shownChildren: [UIViewController] { children.filter(\.isViewLoaded) }
    func appear(_ animated: Bool) {
        if begins(.appearing) { viewWillAppear(animated) }
        for child in shownChildren { child.appear(animated) }
    }
    func appeared(_ animated: Bool) {
        if ends(.appearing) { viewDidAppear(animated) }
        for child in shownChildren { child.appeared(animated) }
    }
    func disappear(_ animated: Bool) {
        if begins(.disappearing) { viewWillDisappear(animated) }
        for child in shownChildren { child.disappear(animated) }
    }
    func disappeared(_ animated: Bool) {
        if ends(.disappearing) { viewDidDisappear(animated) }
        for child in shownChildren { child.disappeared(animated) }
    }
    open func viewWillAppear(_ animated: Bool) {}
    open func viewDidAppear(_ animated: Bool) {}
    open func viewWillDisappear(_ animated: Bool) {}
    open func viewDidDisappear(_ animated: Bool) {}
    open func viewWillLayoutSubviews() {}
    open func viewDidLayoutSubviews() {}
    open func viewSafeAreaInsetsDidChange() {}
    open override var next: UIResponder? { view.superview }
    open func addChild(_ child: UIViewController) {
        child.willMove(toParent: self)
        if child.parent != nil { child.removeFromParent() }
        children.append(child)
        child.parent = self
    }
    open func removeFromParent() {
        guard let parent else { return }
        parent.children.removeAll { $0 === self }
        self.parent = nil
        didMove(toParent: nil)
    }
    open func didMove(toParent parent: UIViewController?) {}
    open func willMove(toParent parent: UIViewController?) {}
    /// Pushes it in a navigation controller, or else presents it.
    open func show(_ other: UIViewController, sender: Any?) {
        guard let parent else { return present(other, animated: true) }
        parent.show(other, sender: sender)
    }
    open func present(_ other: UIViewController, animated: Bool, completion: (() -> Void)? = nil) {
        guard presentedViewController == nil else {
            return Host.warn("A view controller can only present one other at a time")
        }
        other.presentingViewController = self
        if other.isShownByBrowser {
            other.viewDidAppear(animated)
            completion?()
            return
        }
        presentedViewController = other
        withAnimation(animated ? other is UIAlertController ? .alert : .nav : nil) {
            Self.presented.append(other)
            _invalidate()
        } completion: {
            completion?()
        }
    }
    /// Closes what it presents, or else itself.
    open func dismiss(animated: Bool, completion: (() -> Void)? = nil) {
        let top = presentedViewController ?? self
        if let i = Self.presented.firstIndex(where: { $0 === top }) {
            withAnimation(animated ? .alert : nil) {
                for one in Self.presented[i...] { one.presentingViewController?.presentedViewController = nil }
                Self.presented.removeSubrange(i...)
                _invalidate()
            } completion: {
                completion?()
            }
        } else if let parent {
            parent.dismiss(animated: animated, completion: completion)
        } else {
            close?()
            completion?()
        }
    }

    /// What it shows if that is made of SwiftUI's views.
    var content: AnyView? { nil }
}

/// Puts a view controller from UIKit between SwiftUI's views.
@MainActor @preconcurrency public protocol UIViewControllerRepresentable: _Primitive {
    associatedtype UIViewControllerType: UIViewController
    associatedtype Coordinator = Void
    typealias Context = UIViewControllerRepresentableContext<Self>

    func makeUIViewController(context: Context) -> UIViewControllerType
    func updateUIViewController(_ controller: UIViewControllerType, context: Context)
    static func dismantleUIViewController(_ controller: UIViewControllerType, coordinator: Coordinator)
    func makeCoordinator() -> Coordinator
    func sizeThatFits(
        _ proposal: ProposedViewSize, uiViewController: UIViewControllerType, context: Context
    ) -> CGSize?
}

public struct UIViewControllerRepresentableContext<Representable: UIViewControllerRepresentable> {
    public let coordinator: Representable.Coordinator
    public internal(set) var transaction: Transaction
    public internal(set) var environment: EnvironmentValues
}

extension UIViewControllerRepresentable where Coordinator == Void {
    public func makeCoordinator() {}
}

extension UIViewControllerRepresentable {
    public static func dismantleUIViewController(_ controller: UIViewControllerType, coordinator: Coordinator) {}
    public func sizeThatFits(
        _ proposal: ProposedViewSize, uiViewController: UIViewControllerType, context: Context
    ) -> CGSize? { nil }

    public func _build(_ c: _BuildContext) -> [LayoutElement] {
        connect(self, c)
        let made = c.slot(0, nil as (controller: UIViewControllerType, coordinator: Coordinator)?)
        let context = Context(
            coordinator: made.v?.coordinator ?? makeCoordinator(),
            transaction: Transaction(animation: c.env.f.animation),
            environment: c.env)
        let controller = made.v?.controller ?? _updatingViews { makeUIViewController(context: context) }
        controller.close = { c.env.dismiss() }
        if made.v == nil {
            made.v = (controller, context.coordinator)
            _updatingViews {
                UIWindow.shared.hold(controller.view)
            }
            c.node.onRemove.append {
                controller.view.removeFromSuperview()
                Self.dismantleUIViewController(controller, coordinator: context.coordinator)
            }
        }
        _updatingViews { updateUIViewController(controller, context: context) }
        if let content = controller.content { return c.build(content) }
        return [
            UIViewElement(c, controller.view) {
                sizeThatFits($0, uiViewController: controller, context: context)
            }
        ]
    }
}
