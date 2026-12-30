public struct DispatchTime: Comparable, Hashable, Sendable {
    /// Seconds since some moment before the app started.
    let at: Double
    private static let clock = ContinuousClock(), start = clock.now
    public static func now() -> Self {
        let passed = (clock.now - start).components
        return .init(at: 1 + Double(passed.seconds) + Double(passed.attoseconds) / 1e18)
    }
    public static let distantFuture = Self(at: .infinity)
    public init(uptimeNanoseconds: UInt64) { at = Double(uptimeNanoseconds) / 1e9 }
    init(at: Double) { self.at = at }
    public var uptimeNanoseconds: UInt64 { at.isFinite ? UInt64(at * 1e9) : .max }
    public static func < (a: Self, b: Self) -> Bool { a.at < b.at }
    public static func + (a: Self, b: Double) -> Self { .init(at: a.at + b) }
    public static func + (a: Self, b: DispatchTimeInterval) -> Self { .init(at: a.at + b.seconds) }
    public static func - (a: Self, b: Double) -> Self { .init(at: a.at - b) }
    public static func - (a: Self, b: DispatchTimeInterval) -> Self { .init(at: a.at - b.seconds) }
    public func distance(to other: Self) -> DispatchTimeInterval {
        .nanoseconds(Int(clamping: Int64((other.at - at) * 1e9)))
    }
    var wait: Double { max(0, at - Self.now().at) }
}

public enum DispatchTimeInterval: Equatable, Sendable {
    case seconds(Int), milliseconds(Int), microseconds(Int), nanoseconds(Int), never
    var seconds: Double {
        switch self {
        case .seconds(let n): Double(n)
        case .milliseconds(let n): Double(n) / 1e3
        case .microseconds(let n): Double(n) / 1e6
        case .nanoseconds(let n): Double(n) / 1e9
        case .never: .infinity
        }
    }
}

// The page has one thread, so nothing is more urgent than something else.
public struct DispatchQoS: Hashable, Sendable {
    public enum QoSClass: Sendable { case background, utility, `default`, userInitiated, userInteractive, unspecified }
    public let qosClass: QoSClass, relativePriority: Int
    public init(qosClass: QoSClass, relativePriority: Int) {
        (self.qosClass, self.relativePriority) = (qosClass, relativePriority)
    }
    public static let background = Self(qosClass: .background, relativePriority: 0),
        utility = Self(qosClass: .utility, relativePriority: 0),
        `default` = Self(qosClass: .default, relativePriority: 0),
        userInitiated = Self(qosClass: .userInitiated, relativePriority: 0),
        userInteractive = Self(qosClass: .userInteractive, relativePriority: 0),
        unspecified = Self(qosClass: .unspecified, relativePriority: 0)
}
public struct DispatchWorkItemFlags: OptionSet, Sendable {
    public let rawValue: UInt
    public init(rawValue: UInt) { self.rawValue = rawValue }
    public static let barrier = Self(rawValue: 1), detached = Self(rawValue: 2),
        assignCurrentContext = Self(rawValue: 4),
        noQoS = Self(rawValue: 8), inheritQoS = Self(rawValue: 16), enforceQoS = Self(rawValue: 32)
}

public final class DispatchWorkItem: @unchecked Sendable {
    let f: () -> Void
    private var isDone = false, after: [() -> Void] = []
    public private(set) var isCancelled = false
    public init(qos: DispatchQoS = .unspecified, flags: DispatchWorkItemFlags = [], block: @escaping () -> Void) {
        f = block
    }
    public func cancel() { isCancelled = true }
    public func perform() {
        if !isCancelled { f() }
        isDone = true
        for next in after { next() }
        after = []
    }
    public func notify(
        qos: DispatchQoS = .unspecified, flags: DispatchWorkItemFlags = [], queue: DispatchQueue,
        execute f: @escaping () -> Void
    ) { if isDone { queue.async(execute: f) } else { after.append { queue.async(execute: f) } } }
    public func wait() { if !isDone { perform() } }
}

/// Counts work that is still going on.
public final class DispatchGroup: @unchecked Sendable {
    private var count = 0, after: [() -> Void] = []
    public init() {}
    public func enter() { count += 1 }
    public func leave() {
        count -= 1
        guard count == 0 else { return }
        for next in after { next() }
        after = []
    }
    public func notify(
        qos: DispatchQoS = .unspecified, flags: DispatchWorkItemFlags = [], queue: DispatchQueue,
        execute f: @escaping () -> Void
    ) { if count == 0 { queue.async(execute: f) } else { after.append { queue.async(execute: f) } } }
    public func notify(queue: DispatchQueue, work: DispatchWorkItem) { notify(queue: queue) { work.perform() } }
    public func wait() { _ = wait(timeout: .distantFuture) }
    public func wait(timeout: DispatchTime) -> DispatchTimeoutResult { count == 0 ? .success : cannotWait() }
}
public enum DispatchTimeoutResult: Sendable { case success, timedOut }
private func cannotWait() -> DispatchTimeoutResult {
    Host.warn("The preview has one thread, so it cannot wait for other work without stopping it")
    return .timedOut
}
public final class DispatchSemaphore: @unchecked Sendable {
    private var value: Int
    public init(value: Int) { self.value = value }
    @discardableResult public func signal() -> Int {
        value += 1
        return 0
    }
    public func wait() { _ = wait(timeout: .distantFuture) }
    public func wait(timeout: DispatchTime) -> DispatchTimeoutResult {
        guard value > 0 else { return cannotWait() }
        value -= 1
        return .success
    }
}

public final class DispatchSpecificKey<T>: @unchecked Sendable { public init() {} }
public enum DispatchPredicate {
    case onQueue(DispatchQueue), onQueueAsBarrier(DispatchQueue), notOnQueue(DispatchQueue)
}
public func dispatchPrecondition(condition: @autoclosure () -> DispatchPredicate) {}

/// All queues share the page's one thread.
public final class DispatchQueue: Hashable, @unchecked Sendable {
    public static let main = DispatchQueue(label: "com.apple.main-thread")
    private static let shared = DispatchQueue(label: "com.apple.root.default-qos")
    public static func global(qos: DispatchQoS.QoSClass = .default) -> DispatchQueue { shared }
    public struct Attributes: OptionSet, Sendable {
        public let rawValue: UInt
        public init(rawValue: UInt) { self.rawValue = rawValue }
        public static let concurrent = Self(rawValue: 1), initiallyInactive = Self(rawValue: 2)
    }
    public enum AutoreleaseFrequency: Sendable { case inherit, workItem, never }

    public let label: String, qos: DispatchQoS
    private var specific: [ObjectIdentifier: Any] = [:]
    public init(
        label: String, qos: DispatchQoS = .unspecified, attributes: Attributes = [],
        autoreleaseFrequency: AutoreleaseFrequency = .inherit, target: DispatchQueue? = nil
    ) { (self.label, self.qos) = (label, qos) }
    public static func == (a: DispatchQueue, b: DispatchQueue) -> Bool { a === b }
    public func hash(into h: inout Hasher) { h.combine(ObjectIdentifier(self)) }

    public func async(
        group: DispatchGroup? = nil, qos: DispatchQoS = .unspecified, flags: DispatchWorkItemFlags = [],
        execute f: @escaping () -> Void
    ) {
        group?.enter()
        _later(0) {
            f()
            group?.leave()
        }
    }
    public func async(execute w: DispatchWorkItem) { _later(0) { w.perform() } }
    public func async(group: DispatchGroup, execute w: DispatchWorkItem) { async(group: group) { w.perform() } }
    public func asyncAfter(
        deadline d: DispatchTime, qos: DispatchQoS = .unspecified, flags: DispatchWorkItemFlags = [],
        execute f: @escaping () -> Void
    ) { _later(d.wait, f) }
    public func asyncAfter(deadline d: DispatchTime, execute w: DispatchWorkItem) { _later(d.wait) { w.perform() } }
    public func sync<T>(execute f: () throws -> T) rethrows -> T { try f() }
    public func sync<T>(flags: DispatchWorkItemFlags, execute f: () throws -> T) rethrows -> T { try f() }
    public func sync(execute w: DispatchWorkItem) { w.perform() }
    public func activate() {}
    public func suspend() {}
    public func resume() {}
    public static func concurrentPerform(iterations n: Int, execute f: (Int) -> Void) { for i in 0..<n { f(i) } }
    public func setSpecific<T>(key: DispatchSpecificKey<T>, value: T?) { specific[ObjectIdentifier(key)] = value }
    public func getSpecific<T>(key: DispatchSpecificKey<T>) -> T? { specific[ObjectIdentifier(key)] as? T }
    public static func getSpecific<T>(key: DispatchSpecificKey<T>) -> T? { main.getSpecific(key: key) }
}
