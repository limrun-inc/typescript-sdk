/// The page keeps the values, so that they are there after a reload. Foundation's own class forgets them.
open class UserDefaults: NSObject, @unchecked Sendable {
    public static let standard = UserDefaults(domain: "")
    public static let didChangeNotification = Notification.Name("NSUserDefaultsDidChangeNotification")
    public static let argumentDomain = "NSArgumentDomain", globalDomain = "NSGlobalDomain",
        registrationDomain = "NSRegistrationDomain"

    /// Values by the name they are stored with, which starts with the name of the suite.
    nonisolated(unsafe) private static var values: [String: Any] = stored()
    /// All suites see what one registers.
    nonisolated(unsafe) private static var registered: [String: Any] = [:]
    /// What views show. Only these have to be drawn again.
    nonisolated(unsafe) private static var shown = Set<String>()
    private let domain: String

    private init(domain: String) { self.domain = domain }
    public override convenience init() { self.init(domain: "") }
    public convenience init?(suiteName: String?) { self.init(domain: suiteName.map { $0 + "/" } ?? "") }

    // MARK: Reading

    open func object(forKey key: String) -> Any? {
        let value = Self.values[domain + key] ?? Self.registered[key]
        return (value as? URL).map { Data($0.absoluteString.utf8) } ?? value
    }
    open func value(forKey key: String) -> Any? { object(forKey: key) }
    open func string(forKey key: String) -> String? {
        let value = object(forKey: key)
        return value as? String ?? (value as? NSNumber)?.stringValue
    }
    open func array(forKey key: String) -> [Any]? { object(forKey: key) as? [Any] }
    open func stringArray(forKey key: String) -> [String]? { object(forKey: key) as? [String] }
    open func dictionary(forKey key: String) -> [String: Any]? { object(forKey: key) as? [String: Any] }
    open func data(forKey key: String) -> Data? { object(forKey: key) as? Data }
    open func url(forKey key: String) -> URL? {
        let value = Self.values[domain + key] ?? Self.registered[key]
        return value as? URL ?? (value as? String).map { URL(fileURLWithPath: $0) }
    }
    open func integer(forKey key: String) -> Int {
        let value = object(forKey: key)
        return (value as? NSNumber)?.intValue ?? (value as? String).flatMap {
            Int($0.trimmingCharacters(in: .whitespaces))
        } ?? 0
    }
    open func double(forKey key: String) -> Double {
        let value = object(forKey: key)
        return (value as? NSNumber)?.doubleValue ?? (value as? String).map { NSString(string: $0).doubleValue } ?? 0
    }
    open func float(forKey key: String) -> Float { Float(double(forKey: key)) }
    open func bool(forKey key: String) -> Bool {
        let value = object(forKey: key)
        return (value as? NSNumber)?.boolValue
            ?? (value as? String).map { ["1", "yes", "true"].contains($0.lowercased()) } ?? false
    }
    /// For a view, which is then drawn again when the value changes.
    func show(_ key: String) -> Any? {
        Self.shown.insert(domain + key)
        return object(forKey: key)
    }

    // MARK: Writing

    open func set(_ value: Any?, forKey key: String) {
        guard let value else { return removeObject(forKey: key) }
        guard let plain = Self.plain(value) else {
            fatalError("Attempt to insert non-property list object \(value) for key \(key)")
        }
        put(plain, key)
    }
    open func setValue(_ value: Any?, forKey key: String) { set(value, forKey: key) }
    open func set(_ value: Int, forKey key: String) { put(NSNumber(value: value), key) }
    open func set(_ value: Float, forKey key: String) { put(NSNumber(value: value), key) }
    open func set(_ value: Double, forKey key: String) { put(NSNumber(value: value), key) }
    open func set(_ value: Bool, forKey key: String) { put(NSNumber(value: value), key) }
    open func set(_ url: URL?, forKey key: String) { put(url, key) }
    open func removeObject(forKey key: String) { put(nil, key) }

    private func put(_ value: Any?, _ key: String) {
        let name = domain + key
        let text = value.flatMap(Self.text)
        let hasChanged = text != Self.values[name].flatMap(Self.text)
        Self.values[name] = value
        if hasChanged {
            Host.call("save", text.map { name + "\u{0}" + $0 } ?? name)
            if Self.shown.contains(name) { _invalidate() }
        }
        NotificationCenter.default.post(name: Self.didChangeNotification, object: self)
    }

    // MARK: Domains

    open func register(defaults: [String: Any]) {
        for (key, value) in defaults { Self.registered[key] = Self.plain(value) ?? value }
    }
    open func dictionaryRepresentation() -> [String: Any] { Self.registered.merging(own(domain)) { $1 } }
    /// The app's own domain has the name of its bundle.
    open func persistentDomain(forName name: String) -> [String: Any]? {
        let found = own(Self.domain(name))
        return found.isEmpty ? nil : found
    }
    open func setPersistentDomain(_ values: [String: Any], forName name: String) {
        removePersistentDomain(forName: name)
        let suite = UserDefaults(domain: Self.domain(name))
        for (key, value) in values { suite.set(value, forKey: key) }
    }
    open func removePersistentDomain(forName name: String) {
        let suite = UserDefaults(domain: Self.domain(name))
        for key in own(suite.domain).keys { suite.removeObject(forKey: key) }
    }
    @discardableResult open func synchronize() -> Bool { true }
    open func addSuite(named name: String) {}
    open func removeSuite(named name: String) {}
    open func objectIsForced(forKey key: String) -> Bool { false }

    private static func domain(_ name: String) -> String { name == Bundle.main.bundleIdentifier ? "" : name + "/" }
    private func own(_ domain: String) -> [String: Any] {
        var found: [String: Any] = [:]
        for (name, value) in Self.values where name.hasPrefix(domain) && (domain != "" || !name.contains("/")) {
            found[String(name.dropFirst(domain.count))] = value
        }
        return found
    }

    // MARK: What the page stores

    /// What a property list can hold, with every number as an `NSNumber`, which casts to all of Swift's.
    private static func plain(_ value: Any) -> Any? {
        switch value {
        case let value as Bool: return NSNumber(value: value)
        case let value as NSNumber: return value
        case let value as any BinaryInteger: return NSNumber(value: Int64(truncatingIfNeeded: value))
        case let value as any BinaryFloatingPoint: return NSNumber(value: Double(value))
        case let value as String: return value
        case is Data, is Date: return value
        case let list as [Any]:
            let all = list.compactMap(plain)
            return all.count == list.count ? all : nil
        case let values as [String: Any]:
            let all = values.compactMapValues(plain)
            return all.count == values.count ? all : nil
        default: return nil
        }
    }
    private static func text(_ value: Any) -> String? {
        func written(_ value: Any) -> Any {
            switch value {
            case let data as Data: ["$data": data.base64EncodedString()]
            case let date as Date: ["$date": date.timeIntervalSinceReferenceDate]
            case let url as URL: ["$url": url.absoluteString]
            case let list as [Any]: list.map(written)
            case let values as [String: Any]: values.mapValues(written)
            default: value
            }
        }
        let options: JSONSerialization.WritingOptions = [.sortedKeys, .withoutEscapingSlashes]
        let data = try? JSONSerialization.data(withJSONObject: [written(value)], options: options)
        return data.map { String(decoding: $0, as: UTF8.self) }
    }
    private static func stored() -> [String: Any] {
        func read(_ value: Any) -> Any {
            if let list = value as? [Any] { return list.map(read) }
            guard let values = value as? [String: Any] else { return value }
            if values.count == 1 {
                if let data = (values["$data"] as? String).flatMap({ Data(base64Encoded: $0) }) { return data }
                if let time = values["$date"] as? Double { return Date(timeIntervalSinceReferenceDate: time) }
                if let url = (values["$url"] as? String).flatMap(URL.init(string:)) { return url }
            }
            return values.mapValues(read)
        }
        func parsed(_ text: String) -> Any? { try? JSONSerialization.jsonObject(with: Data(text.utf8)) }
        let texts = Host.ask("stored").flatMap(parsed) as? [String: String] ?? [:]
        return texts.compactMapValues { (parsed($0) as? [Any])?.first.map(read) }
    }
}
