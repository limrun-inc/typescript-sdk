/// Behaves as on a device without an iCloud account: values stay in the app, and no change comes from elsewhere.
open class NSUbiquitousKeyValueStore: NSObject, @unchecked Sendable {
    public static let `default` = NSUbiquitousKeyValueStore()
    public static let didChangeExternallyNotification = Notification.Name(
        "NSUbiquitousKeyValueStoreDidChangeExternallyNotification")
    open private(set) var dictionaryRepresentation: [String: Any] = [:]

    open func object(forKey key: String) -> Any? { dictionaryRepresentation[key] }
    open func string(forKey key: String) -> String? { object(forKey: key) as? String }
    open func array(forKey key: String) -> [Any]? { object(forKey: key) as? [Any] }
    open func dictionary(forKey key: String) -> [String: Any]? { object(forKey: key) as? [String: Any] }
    open func data(forKey key: String) -> Data? { object(forKey: key) as? Data }
    open func bool(forKey key: String) -> Bool { number(key)?.boolValue ?? false }
    open func double(forKey key: String) -> Double { number(key)?.doubleValue ?? 0 }
    open func longLong(forKey key: String) -> Int64 { number(key)?.int64Value ?? 0 }
    private func number(_ key: String) -> NSNumber? {
        switch object(forKey: key) {
        case let value as NSNumber: value
        case let value as Bool: NSNumber(value: value)
        case let value as Int: NSNumber(value: value)
        case let value as Int64: NSNumber(value: value)
        case let value as Double: NSNumber(value: value)
        default: nil
        }
    }

    open func set(_ value: Any?, forKey key: String) { dictionaryRepresentation[key] = value }
    open func set(_ value: String?, forKey key: String) { dictionaryRepresentation[key] = value }
    open func set(_ value: Data?, forKey key: String) { dictionaryRepresentation[key] = value }
    open func set(_ value: [Any]?, forKey key: String) { dictionaryRepresentation[key] = value }
    open func set(_ value: [String: Any]?, forKey key: String) { dictionaryRepresentation[key] = value }
    open func set(_ value: Bool, forKey key: String) { dictionaryRepresentation[key] = value }
    open func set(_ value: Double, forKey key: String) { dictionaryRepresentation[key] = value }
    open func set(_ value: Int64, forKey key: String) { dictionaryRepresentation[key] = value }
    open func removeObject(forKey key: String) { dictionaryRepresentation[key] = nil }
    @discardableResult open func synchronize() -> Bool { true }
}
public let NSUbiquitousKeyValueStoreChangeReasonKey = "NSUbiquitousKeyValueStoreChangeReasonKey"
public let NSUbiquitousKeyValueStoreChangedKeysKey = "NSUbiquitousKeyValueStoreChangedKeysKey"
public let NSUbiquitousKeyValueStoreServerChange = 0
public let NSUbiquitousKeyValueStoreInitialSyncChange = 1
public let NSUbiquitousKeyValueStoreQuotaViolationChange = 2
public let NSUbiquitousKeyValueStoreAccountChange = 3
