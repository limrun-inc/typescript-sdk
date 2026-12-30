public struct UNAuthorizationOptions: OptionSet, Sendable {
    public let rawValue: UInt
    public init(rawValue: UInt) { self.rawValue = rawValue }
    public static let badge = Self(rawValue: 1), sound = Self(rawValue: 2), alert = Self(rawValue: 4),
        criticalAlert = Self(rawValue: 16), providesAppNotificationSettings = Self(rawValue: 32),
        provisional = Self(rawValue: 64)
}
public enum UNAuthorizationStatus: Int, Sendable { case notDetermined, denied, authorized, provisional, ephemeral }
public struct UNNotificationPresentationOptions: OptionSet, Sendable {
    public let rawValue: UInt
    public init(rawValue: UInt) { self.rawValue = rawValue }
    public static let badge = Self(rawValue: 1), sound = Self(rawValue: 2), list = Self(rawValue: 8),
        banner = Self(rawValue: 16)
}
public final class UNNotificationSettings: NSObject, @unchecked Sendable {
    public var authorizationStatus: UNAuthorizationStatus { .denied }
}
@MainActor public protocol UNUserNotificationCenterDelegate: AnyObject {
    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse) async
    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification) async
        -> UNNotificationPresentationOptions
}
extension UNUserNotificationCenterDelegate {
    public func userNotificationCenter(
        _ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse
    ) async {}
    public func userNotificationCenter(
        _ center: UNUserNotificationCenter, willPresent notification: UNNotification
    ) async -> UNNotificationPresentationOptions { [] }
}
/// Behaves as if the person had turned notifications off, since a preview should not send them any.
public final class UNUserNotificationCenter: NSObject, @unchecked Sendable {
    private static let shared = UNUserNotificationCenter()
    public static func current() -> UNUserNotificationCenter { shared }
    public weak var delegate: (any UNUserNotificationCenterDelegate)?
    private var categories: Set<UNNotificationCategory> = []

    public func requestAuthorization(options: UNAuthorizationOptions = []) async throws -> Bool { false }
    public func requestAuthorization(
        options: UNAuthorizationOptions = [], completionHandler f: @escaping @Sendable (Bool, (any Error)?) -> Void
    ) { _later(0) { f(false, nil) } }
    public func notificationSettings() async -> UNNotificationSettings { UNNotificationSettings() }
    public func getNotificationSettings(completionHandler f: @escaping @Sendable (UNNotificationSettings) -> Void) {
        _later(0) { f(UNNotificationSettings()) }
    }
    public func setNotificationCategories(_ new: Set<UNNotificationCategory>) { categories = new }
    public func notificationCategories() async -> Set<UNNotificationCategory> { categories }
    public func add(_ request: UNNotificationRequest) async throws {}
    public func add(
        _ request: UNNotificationRequest, withCompletionHandler f: (@Sendable ((any Error)?) -> Void)? = nil
    ) { if let f { _later(0) { f(nil) } } }
    public func deliveredNotifications() async -> [UNNotification] { [] }
    public func pendingNotificationRequests() async -> [UNNotificationRequest] { [] }
    public func removeDeliveredNotifications(withIdentifiers: [String]) {}
    public func removePendingNotificationRequests(withIdentifiers: [String]) {}
    public func removeAllDeliveredNotifications() {}
    public func removeAllPendingNotificationRequests() {}
    public func setBadgeCount(_ count: Int, withCompletionHandler f: (@Sendable ((any Error)?) -> Void)? = nil) {
        if let f { _later(0) { f(nil) } }
    }
}
