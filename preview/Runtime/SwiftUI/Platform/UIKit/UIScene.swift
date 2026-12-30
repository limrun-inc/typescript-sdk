@MainActor @preconcurrency open class UIScene: UIResponder {
    public enum ActivationState: Int, Sendable {
        case unattached = -1
        case foregroundActive, foregroundInactive, background
    }
    nonisolated public static let willDeactivateNotification = Notification.Name("UISceneWillDeactivate"),
        didActivateNotification = Notification.Name("UISceneDidActivate"),
        didEnterBackgroundNotification = Notification.Name("UISceneDidEnterBackground"),
        willEnterForegroundNotification = Notification.Name("UISceneWillEnterForeground")
    public var activationState: ActivationState {
        switch Session.shared.phase {
        case .active: .foregroundActive
        case .inactive: .foregroundInactive
        case .background: .background
        }
    }
    public internal(set) lazy var session = UISceneSession(scene: self)
    public var delegate: (any UISceneDelegate)?
    /// What the scene was opened with. A preview always opens empty.
    @MainActor @preconcurrency public final class ConnectionOptions {
        public let urlContexts: Set<UIOpenURLContext> = []
        public let userActivities: Set<NSUserActivity> = []
        public let shortcutItem: UIApplicationShortcutItem? = nil
    }
}
@MainActor @preconcurrency public final class UISceneSession: NSObject {
    public struct Role: RawRepresentable, Hashable, Sendable {
        public let rawValue: String
        public init(rawValue: String) { self.rawValue = rawValue }
        public static let windowApplication = Self(rawValue: "UIWindowSceneSessionRoleApplication")
    }
    public private(set) weak var scene: UIScene?
    public let role = Role.windowApplication, persistentIdentifier = "preview"
    init(scene: UIScene) { self.scene = scene }
}
@MainActor @preconcurrency public final class UISceneConfiguration: NSObject {
    public let name: String?, role: UISceneSession.Role
    public var delegateClass: AnyClass?, sceneClass: AnyClass?
    public init(name: String?, sessionRole: UISceneSession.Role) { (self.name, role) = (name, sessionRole) }
}
public final class UIOpenURLContext: NSObject {
    public let url: URL
    init(url: URL) { self.url = url }
}
/// What the user was doing, to hand it to another device or to search.
open class NSUserActivity: NSObject {
    public let activityType: String
    open var title: String?, userInfo: [AnyHashable: Any]?, webpageURL: URL?
    open var isEligibleForHandoff = true, isEligibleForSearch = false, isEligibleForPrediction = false
    public init(activityType: String) { self.activityType = activityType }
    open func becomeCurrent() {}
    open func resignCurrent() {}
    open func invalidate() {}
}
public let NSUserActivityTypeBrowsingWeb = "NSUserActivityTypeBrowsingWeb"
open class UIApplicationShortcutItem: NSObject {
    public let type: String, localizedTitle: String
    public init(type: String, localizedTitle: String) { (self.type, self.localizedTitle) = (type, localizedTitle) }
}
/// The one scene of the preview.
@MainActor @preconcurrency public final class UIWindowScene: UIScene {
    static let shared = UIWindowScene()
    public var windows: [UIWindow] { [.current] }
    public var keyWindow: UIWindow? { .current }
    public var screen: UIScreen { .main }
}
extension UIApplication { public var connectedScenes: Set<UIScene> { [UIWindowScene.shared] } }
extension UIWindow {
    public struct Level: RawRepresentable, Hashable, Sendable {
        public let rawValue: CGFloat
        public init(rawValue: CGFloat) { self.rawValue = rawValue }
        public static let normal = Self(rawValue: 0), statusBar = Self(rawValue: 1000), alert = Self(rawValue: 2000)
        public static func + (a: Self, b: CGFloat) -> Self { Self(rawValue: a.rawValue + b) }
    }
    public var windowScene: UIWindowScene? { .shared }
    public func makeKey() {}
    public func makeKeyAndVisible() { isHidden = false }
    func show() {
        if isShown { return }
        isShown = true
        if UIWindow.isMadeByApp, UIWindow.made == nil {
            UIWindow.made = self
        } else {
            UIWindow.above.append(.init(self))
        }
        _viewChanged()
    }
    func hide() {
        if !isShown { return }
        isShown = false
        UIWindow.above.removeAll { $0.window == nil || $0.window === self }
        _viewChanged()
    }
}

extension UIWindow {
    /// The app keeps its windows. One that it lets go of disappears.
    struct Above {
        private static var last = 0
        let number: Int
        weak var window: UIWindow?
        init(_ window: UIWindow) {
            Self.last += 1
            (number, self.window) = (Self.last, window)
        }
    }
    static var above: [Above] = []
}
public struct UIInterfaceOrientationMask: OptionSet, Sendable {
    public let rawValue: UInt
    public init(rawValue: UInt) { self.rawValue = rawValue }
    public static let portrait = Self(rawValue: 2), portraitUpsideDown = Self(rawValue: 4),
        landscapeRight = Self(rawValue: 8), landscapeLeft = Self(rawValue: 16),
        landscape: Self = [.landscapeLeft, .landscapeRight], all: Self = [.portrait, .portraitUpsideDown, .landscape],
        allButUpsideDown: Self = [.portrait, .landscape]
}
