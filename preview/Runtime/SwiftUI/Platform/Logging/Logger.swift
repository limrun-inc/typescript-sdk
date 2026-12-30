public struct OSLogPrivacy: Sendable {
    public enum Mask: Sendable { case none, hash }
    public static let `public` = Self(), `private` = Self(), sensitive = Self(), auto = Self()
    public static func `private`(mask: Mask) -> Self { Self() }
    public static func auto(mask: Mask) -> Self { Self() }
}
/// A text for the log. The browser's console shows all of it, because only the developer sees that.
public struct OSLogMessage: ExpressibleByStringInterpolation, Sendable {
    public struct StringInterpolation: StringInterpolationProtocol {
        var text = ""
        public init(literalCapacity: Int, interpolationCount: Int) {}
        public mutating func appendLiteral(_ s: String) { text += s }
        public mutating func appendInterpolation(_ value: @autoclosure () -> Any?, privacy: OSLogPrivacy = .auto) {
            text += value().map { "\($0)" } ?? "nil"
        }
    }
    let text: String
    public init(stringLiteral s: String) { text = s }
    public init(stringInterpolation i: StringInterpolation) { text = i.text }
}
public struct OSLogType: Equatable, Sendable {
    let name: String
    public static let `default` = Self(name: ""), info = Self(name: ""), debug = Self(name: ""),
        error = Self(name: "error: "), fault = Self(name: "fault: ")
}

public final class OSLog: Sendable {
    let category: String
    public init(subsystem: String, category: String) { self.category = category }
    public static let `default` = OSLog(subsystem: "", category: ""), disabled = OSLog(subsystem: "", category: "")
}

public struct Logger: Sendable {
    let category: String
    public init(subsystem: String, category: String) { self.category = category }
    public init(_ log: OSLog) { category = log.category }
    public init() { category = "" }
    public func log(level: OSLogType, _ m: OSLogMessage) {
        print((category.isEmpty ? "" : "[\(category)] ") + level.name + m.text)
    }
    public func log(_ m: OSLogMessage) { log(level: .default, m) }
    public func info(_ m: OSLogMessage) { log(level: .info, m) }
    public func debug(_ m: OSLogMessage) { log(level: .debug, m) }
    public func trace(_ m: OSLogMessage) { log(level: .debug, m) }
    public func notice(_ m: OSLogMessage) { log(level: .default, m) }
    public func warning(_ m: OSLogMessage) { log(level: OSLogType(name: "warning: "), m) }
    public func error(_ m: OSLogMessage) { log(level: .error, m) }
    public func critical(_ m: OSLogMessage) { log(level: .fault, m) }
    public func fault(_ m: OSLogMessage) { log(level: .fault, m) }
}
public func os_log(_ type: OSLogType = .default, log: OSLog = .default, _ m: OSLogMessage) {
    Logger(log).log(level: type, m)
}

// Signposts are for Instruments, which cannot look into a page.
public struct OSSignpostID: Hashable, Sendable {
    public static let exclusive = Self()
    public init() {}
    public init(log: OSLog) {}
    public init(log: OSLog, object: AnyObject) {}
}
public enum OSSignpostType: UInt8, Sendable { case event, begin, end }
public func os_signpost(
    _ type: OSSignpostType, dso: UnsafeRawPointer? = nil, log: OSLog, name: StaticString,
    signpostID: OSSignpostID = .exclusive
) {}
public func os_signpost(
    _ type: OSSignpostType, dso: UnsafeRawPointer? = nil, log: OSLog, name: StaticString,
    signpostID: OSSignpostID = .exclusive, _ format: StaticString, _ values: Any...
) {}
public final class OSSignpostIntervalState: Sendable {}
public struct OSSignposter: Sendable {
    public init(subsystem: String, category: String) {}
    public init(logHandle: OSLog) {}
    public init(logger: Logger) {}
    public init() {}
    public static let disabled = Self()
    public var isEnabled: Bool { false }
    public func makeSignpostID() -> OSSignpostID { .init() }
    public func makeSignpostID(from object: AnyObject) -> OSSignpostID { .init() }
    public func beginInterval(_ name: StaticString, id: OSSignpostID = .exclusive) -> OSSignpostIntervalState {
        .init()
    }
    public func beginInterval(
        _ name: StaticString, id: OSSignpostID = .exclusive, _ message: @autoclosure () -> OSLogMessage
    ) -> OSSignpostIntervalState { .init() }
    public func endInterval(_ name: StaticString, _ state: OSSignpostIntervalState) {}
    public func endInterval(
        _ name: StaticString, _ state: OSSignpostIntervalState, _ message: @autoclosure () -> OSLogMessage
    ) {}
    public func emitEvent(_ name: StaticString, id: OSSignpostID = .exclusive) {}
    public func emitEvent(
        _ name: StaticString, id: OSSignpostID = .exclusive, _ message: @autoclosure () -> OSLogMessage
    ) {}
    public func withIntervalSignpost<T>(
        _ name: StaticString, id: OSSignpostID = .exclusive, around f: () throws -> T
    ) rethrows -> T { try f() }
}
