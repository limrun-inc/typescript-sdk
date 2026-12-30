public protocol DispatchSourceProtocol: AnyObject, Sendable {
    func setEventHandler(qos: DispatchQoS, flags: DispatchWorkItemFlags, handler: (() -> Void)?)
    func setCancelHandler(qos: DispatchQoS, flags: DispatchWorkItemFlags, handler: (() -> Void)?)
    func activate()
    func resume()
    func suspend()
    func cancel()
    var isCancelled: Bool { get }
}
extension DispatchSourceProtocol {
    public func setEventHandler(handler: (() -> Void)?) {
        setEventHandler(qos: .unspecified, flags: [], handler: handler)
    }
    public func setCancelHandler(handler: (() -> Void)?) {
        setCancelHandler(qos: .unspecified, flags: [], handler: handler)
    }
}
public protocol DispatchSourceTimer: DispatchSourceProtocol {
    func schedule(deadline: DispatchTime, repeating: DispatchTimeInterval, leeway: DispatchTimeInterval)
}
extension DispatchSourceTimer {
    public func schedule(deadline: DispatchTime, repeating: DispatchTimeInterval = .never) {
        schedule(deadline: deadline, repeating: repeating, leeway: .nanoseconds(0))
    }
    public func schedule(
        deadline: DispatchTime, repeating: Double, leeway: DispatchTimeInterval = .nanoseconds(0)
    ) { schedule(deadline: deadline, repeating: .microseconds(Int(repeating * 1e6)), leeway: leeway) }
}
/// Would tell when memory gets short. The page is never told, so it never does.
public protocol DispatchSourceMemoryPressure: DispatchSourceProtocol {
    var data: DispatchSource.MemoryPressureEvent { get }
}

public class DispatchSource: @unchecked Sendable {
    public struct MemoryPressureEvent: OptionSet, Sendable {
        public let rawValue: UInt
        public init(rawValue: UInt) { self.rawValue = rawValue }
        public static let normal = Self(rawValue: 1), warning = Self(rawValue: 2), critical = Self(rawValue: 4),
            all: Self = [.normal, .warning, .critical]
    }
    public struct TimerFlags: OptionSet, Sendable {
        public let rawValue: UInt
        public init(rawValue: UInt) { self.rawValue = rawValue }
        public static let strict = Self(rawValue: 1)
    }
    public static func makeTimerSource(flags: TimerFlags = [], queue: DispatchQueue? = nil) -> any DispatchSourceTimer {
        TimerSource()
    }
    public static func makeMemoryPressureSource(eventMask: MemoryPressureEvent, queue: DispatchQueue? = nil)
        -> any DispatchSourceMemoryPressure
    { PressureSource() }

    fileprivate var handler: (() -> Void)?, ending: (() -> Void)?
    fileprivate var isActive = false { didSet { if isActive != oldValue { changed() } } }
    public private(set) var isCancelled = false
    fileprivate func changed() {}
    public func setEventHandler(qos: DispatchQoS, flags: DispatchWorkItemFlags, handler: (() -> Void)?) {
        self.handler = handler
    }
    public func setCancelHandler(qos: DispatchQoS, flags: DispatchWorkItemFlags, handler: (() -> Void)?) {
        ending = handler
    }
    public func activate() { isActive = !isCancelled }
    public func resume() { activate() }
    public func suspend() { isActive = false }
    public func cancel() {
        guard !isCancelled else { return }
        isCancelled = true
        isActive = false
        if let ending { _later(0, ending) }
    }
}
private final class PressureSource: DispatchSource, DispatchSourceMemoryPressure, @unchecked Sendable {
    let data = DispatchSource.MemoryPressureEvent.normal
}
private final class TimerSource: DispatchSource, DispatchSourceTimer, @unchecked Sendable {
    private var next: DispatchTime?, interval = DispatchTimeInterval.never
    /// Changes when waiting starts anew, so that what waited before does nothing.
    private var turn = 0
    func schedule(deadline: DispatchTime, repeating: DispatchTimeInterval, leeway: DispatchTimeInterval) {
        (next, interval) = (deadline, repeating)
        if isActive { changed() }
    }
    override func changed() {
        turn += 1
        guard isActive, let next, next != .distantFuture else { return }
        let turn = turn
        _later(next.wait) { [weak self] in
            guard let self, self.turn == turn else { return }
            // What was missed while the page was busy is not made up for.
            self.next = self.interval == .never ? nil : max(next + self.interval, .now())
            self.handler?()
            if self.turn == turn { self.changed() }
        }
    }
}
