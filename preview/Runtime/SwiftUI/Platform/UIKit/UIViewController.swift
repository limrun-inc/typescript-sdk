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
    open var navigationController: UINavigationController? { nil }
    open func setNeedsUpdateOfSupportedInterfaceOrientations() {}
    open var title: String?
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
        if on {
            viewWillAppear(false)
            Session.shared.afterCommit.append { [weak self] in self?.viewDidAppear(false) }
            _invalidate()
        } else {
            viewWillDisappear(false)
            viewDidDisappear(false)
        }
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
        child.removeFromParent()
        children.append(child)
        child.parent = self
    }
    open func removeFromParent() {
        parent?.children.removeAll { $0 === self }
        parent = nil
    }
    open func didMove(toParent parent: UIViewController?) {}
    open func willMove(toParent parent: UIViewController?) {}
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

/// Lets code build that looks for one around it. SwiftUI's own navigation is not made of view controllers here.
@MainActor @preconcurrency public protocol UINavigationControllerDelegate: AnyObject {}
@MainActor @preconcurrency open class UINavigationController: UIViewController {
    open var viewControllers: [UIViewController] = []
    open var interactivePopGestureRecognizer: UIGestureRecognizer? { nil }
    open var transitionCoordinator: AnyObject? { nil }
}
