@MainActor @preconcurrency public final class UIPasteboard {
    public static let general = UIPasteboard()
    public var string: String? { didSet { Host.call("copy", string ?? "") } }
    public var url: URL? {
        get { string.flatMap { URL(string: $0) } }
        set { string = newValue?.absoluteString }
    }
    public var hasURLs: Bool { url != nil }
    public var hasStrings: Bool { string != nil }
    public var image: UIImage?, images: [UIImage]?
    public var hasImages: Bool { image != nil || images?.isEmpty == false }
    public func setData(_ data: Data, forPasteboardType type: String) {
        Host.warn("Only text can be copied yet")
    }
}

public struct UIBackgroundTaskIdentifier: RawRepresentable, Hashable, Sendable {
    public let rawValue: Int
    public init(rawValue: Int) { self.rawValue = rawValue }
    public static let invalid = Self(rawValue: 0)
}

@MainActor @preconcurrency public final class UIApplication: UIResponder {
    public enum State: Int, Sendable { case active, inactive, background }
    public var applicationState: State {
        switch Session.shared.phase {
        case .active: .active
        case .inactive: .inactive
        case .background: .background
        }
    }
    // A page is never put into the background for good.
    public func beginBackgroundTask(
        withName: String? = nil, expirationHandler: (@MainActor @Sendable () -> Void)? = nil
    )
        -> UIBackgroundTaskIdentifier
    { UIBackgroundTaskIdentifier(rawValue: 1) }
    public func endBackgroundTask(_ id: UIBackgroundTaskIdentifier) {}
    public var windows: [UIWindow] { [.current] }
    public var keyWindow: UIWindow? { .current }
    public var delegate: (any UIApplicationDelegate)?
    public static let shared = UIApplication()
    public static let openSettingsURLString = "app-settings:"
    public static let didBecomeActiveNotification = Notification.Name("didBecomeActive"),
        willResignActiveNotification = Notification.Name("willResignActive"),
        didEnterBackgroundNotification = Notification.Name("didEnterBackground"),
        willEnterForegroundNotification = Notification.Name("willEnterForeground"),
        didFinishLaunchingNotification = Notification.Name("didFinishLaunching"),
        willTerminateNotification = Notification.Name("willTerminate"),
        didReceiveMemoryWarningNotification = Notification.Name("didReceiveMemoryWarning")
    public func open(_ u: URL, options: [Int: Any] = [:], completionHandler: ((Bool) -> Void)? = nil) {
        Host.call("open", u.absoluteString)
        completionHandler?(true)
    }
    public func canOpenURL(_ u: URL) -> Bool { true }
    public var isIdleTimerDisabled = false
    /// The preview is always in front, where there is no limit.
    public var backgroundTimeRemaining: TimeInterval { .greatestFiniteMagnitude }
    nonisolated public static let
        protectedDataWillBecomeUnavailableNotification = Notification.Name(
            "UIApplicationProtectedDataWillBecomeUnavailable"),
        protectedDataDidBecomeAvailableNotification = Notification.Name("UIApplicationProtectedDataDidBecomeAvailable")
    /// Without a push service the app never gets an address for notifications.
    public func registerForRemoteNotifications() {}
    public func unregisterForRemoteNotifications() {}
    public var isRegisteredForRemoteNotifications: Bool { false }
    @discardableResult public func sendAction(
        _ action: Selector, to target: Any?, from sender: Any?, for event: UIEvent?
    ) -> Bool {
        if let target { action.perform(on: target as AnyObject, self) } else { UIWindow.shared.endEditing(true) }
        return true
    }
    public var applicationIconBadgeNumber = 0
    public var supportsAlternateIcons: Bool { true }
    public private(set) var alternateIconName: String?
    public func setAlternateIconName(_ name: String?, completionHandler: (((any Error)?) -> Void)? = nil) {
        alternateIconName = name
        if let completionHandler { DispatchQueue.main.async { completionHandler(nil) } }
    }
    public func setAlternateIconName(_ name: String?) async throws { alternateIconName = name }
    public var preferredContentSizeCategory: UIContentSizeCategory {
        UIContentSizeCategory(currentTraits.dynamicTypeSize)
    }
    public var userInterfaceLayoutDirection: UIUserInterfaceLayoutDirection {
        currentTraits.layoutDirection == .rightToLeft ? .rightToLeft : .leftToRight
    }
}
public enum UIUserInterfaceLayoutDirection: Int, Sendable { case leftToRight, rightToLeft }

public enum UIDeviceOrientation: Int, Sendable {
    case unknown, portrait, portraitUpsideDown, landscapeLeft, landscapeRight, faceUp, faceDown
    public var isPortrait: Bool { self == .portrait || self == .portraitUpsideDown }
    public var isLandscape: Bool { self == .landscapeLeft || self == .landscapeRight }
    public var isFlat: Bool { self == .faceUp || self == .faceDown }
    public var isValidInterfaceOrientation: Bool { isPortrait || isLandscape }
}

@MainActor @preconcurrency public final class UIDevice {
    public static let current = UIDevice()
    public enum Idiom: Sendable { case phone, pad, mac, unspecified }
    public var userInterfaceIdiom: Idiom { Session.shared.device.isPad ? .pad : .phone }
    public var name: String { model }
    public var model: String { userInterfaceIdiom == .pad ? "iPad" : "iPhone" }
    public var systemName: String { "iOS" }
    public var systemVersion: String { "27.0" }
    public var identifierForVendor: UUID? { UUID(uuidString: "00000000-0000-0000-0000-000000000001") }
    public var orientation: UIDeviceOrientation {
        Session.shared.screen.width > Session.shared.screen.height ? .landscapeLeft : .portrait
    }
    nonisolated public static let orientationDidChangeNotification = Notification.Name("UIDeviceOrientationDidChange")
    public func beginGeneratingDeviceOrientationNotifications() {}
    public func endGeneratingDeviceOrientationNotifications() {}
    public var isBatteryMonitoringEnabled: Bool {
        get { false }
        set {}
    }
    public enum BatteryState: Int, Sendable { case unknown, unplugged, charging, full }
    /// Browsers on iOS do not tell.
    public var batteryLevel: Float { -1 }
    public var batteryState: BatteryState { .unknown }
}

@MainActor @preconcurrency public final class UIScreen {
    public static let main = UIScreen()
    public var bounds: CGRect { CGRect(origin: .zero, size: Session.shared.screen) }
    public var scale: CGFloat { 3 }
    public var traitCollection: UITraitCollection { .current }
}
