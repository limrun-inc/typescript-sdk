/// `UINavigationBar.appearance()` and the like, which style everything of a kind. What apps set there is kept, but
/// SwiftUI's bars do not follow it yet.
@MainActor @preconcurrency public protocol UIAppearance: AnyObject {}
nonisolated(unsafe) private var appearances: [ObjectIdentifier: AnyObject] = [:]
extension UIAppearance {
    static func shared(_ make: () -> Self) -> Self {
        if let known = appearances[ObjectIdentifier(self)] as? Self { return known }
        Host.warn("\(self).appearance() has no effect yet")
        let new = make()
        appearances[ObjectIdentifier(self)] = new
        return new
    }
}
extension UIWindow: UIAppearance {
    public static func appearance() -> UIWindow { shared { UIWindow(frame: .zero) as! Self } }
}
extension UITableView: UIAppearance {
    public static func appearance() -> UITableView { shared { UITableView(frame: .zero) as! Self } }
}
extension UITextView: UIAppearance {
    public static func appearance() -> UITextView { shared { UITextView(frame: .zero) as! Self } }
}
extension UITextField: UIAppearance {
    public static func appearance() -> UITextField { shared { UITextField(frame: .zero) as! Self } }
}
extension UIPageControl: UIAppearance {
    public static func appearance() -> UIPageControl { shared { UIPageControl(frame: .zero) as! Self } }
}
extension UISegmentedControl: UIAppearance {
    public static func appearance() -> UISegmentedControl { shared { UISegmentedControl(frame: .zero) as! Self } }
}
extension UISwitch: UIAppearance {
    public static func appearance() -> UISwitch { shared { UISwitch(frame: .zero) as! Self } }
}

@MainActor @preconcurrency open class UINavigationBar: UIView {
    open var barTintColor: UIColor?, isTranslucent = true, shadowImage: UIImage?
    open var prefersLargeTitles = false { didSet { SwiftUI._viewChanged() } }
    open var titleTextAttributes: [NSAttributedString.Key: Any]?,
        largeTitleTextAttributes: [NSAttributedString.Key: Any]?
    open var standardAppearance = UINavigationBarAppearance(), scrollEdgeAppearance: UINavigationBarAppearance?,
        compactAppearance: UINavigationBarAppearance?
    open var backIndicatorImage: UIImage?, backIndicatorTransitionMaskImage: UIImage?
    open func setBackgroundImage(_ image: UIImage?, for metrics: UIBarMetrics) {}
}
@MainActor @preconcurrency open class UIToolbar: UIView {
    open var items: [UIBarButtonItem]?, barTintColor: UIColor?, isTranslucent = true
    open func setItems(_ items: [UIBarButtonItem]?, animated: Bool) { self.items = items }
}
extension UINavigationBar: UIAppearance {
    public static func appearance() -> UINavigationBar { shared { UINavigationBar(frame: .zero) as! Self } }
}
@MainActor @preconcurrency open class UITabBar: UIView {
    open var barTintColor: UIColor?, unselectedItemTintColor: UIColor?, isTranslucent = true
    open var backgroundImage: UIImage?, shadowImage: UIImage?
    open var standardAppearance = UITabBarAppearance(), scrollEdgeAppearance: UITabBarAppearance?
}
extension UITabBar: UIAppearance {
    public static func appearance() -> UITabBar { shared { UITabBar(frame: .zero) as! Self } }
}
extension UIBarButtonItem: UIAppearance {
    public static func appearance() -> UIBarButtonItem { shared { UIBarButtonItem() as! Self } }
    public func setTitleTextAttributes(_ attributes: [NSAttributedString.Key: Any]?, for state: UIControl.State) {}
}
public enum UIBarMetrics: Int, Sendable { case `default` = 0, compact }

@MainActor @preconcurrency open class UIBarAppearance: NSObject {
    open var backgroundColor: UIColor?, shadowColor: UIColor?, backgroundImage: UIImage?
    open func configureWithDefaultBackground() {}
    open func configureWithOpaqueBackground() {}
    open func configureWithTransparentBackground() {}
}
@MainActor @preconcurrency open class UINavigationBarAppearance: UIBarAppearance {
    open var titleTextAttributes: [NSAttributedString.Key: Any] = [:],
        largeTitleTextAttributes: [NSAttributedString.Key: Any] = [:]
}
@MainActor @preconcurrency open class UITabBarAppearance: UIBarAppearance {
    open var stackedLayoutAppearance = UITabBarItemAppearance(), inlineLayoutAppearance = UITabBarItemAppearance(),
        compactInlineLayoutAppearance = UITabBarItemAppearance()
}
@MainActor @preconcurrency open class UITabBarItemAppearance: NSObject {
    public final class State: NSObject {
        public var iconColor: UIColor?, titleTextAttributes: [NSAttributedString.Key: Any] = [:]
    }
    public let normal = State(), selected = State()
}
