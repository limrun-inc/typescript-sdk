import Foundation

public protocol SchedulerTimeIntervalConvertible {
    static func seconds(_ s: Int) -> Self
    static func seconds(_ s: Double) -> Self
    static func milliseconds(_ ms: Int) -> Self
    static func microseconds(_ us: Int) -> Self
    static func nanoseconds(_ ns: Int) -> Self
}

public protocol Scheduler<SchedulerTimeType> {
    associatedtype SchedulerTimeType: Strideable where SchedulerTimeType.Stride: SchedulerTimeIntervalConvertible
    associatedtype SchedulerOptions
    var now: SchedulerTimeType { get }
    var minimumTolerance: SchedulerTimeType.Stride { get }
    func schedule(options: SchedulerOptions?, _ action: @escaping () -> Void)
    func schedule(
        after date: SchedulerTimeType, tolerance: SchedulerTimeType.Stride, options: SchedulerOptions?,
        _ action: @escaping () -> Void)
    func schedule(
        after date: SchedulerTimeType, interval: SchedulerTimeType.Stride, tolerance: SchedulerTimeType.Stride,
        options: SchedulerOptions?, _ action: @escaping () -> Void
    ) -> any Cancellable
}

extension Scheduler {
    public var minimumTolerance: SchedulerTimeType.Stride { .seconds(0) }
    public func schedule(_ action: @escaping () -> Void) { schedule(options: nil, action) }
    public func schedule(after date: SchedulerTimeType, _ action: @escaping () -> Void) {
        schedule(after: date, tolerance: minimumTolerance, options: nil, action)
    }
    public func schedule(
        after date: SchedulerTimeType, tolerance: SchedulerTimeType.Stride, _ action: @escaping () -> Void
    ) { schedule(after: date, tolerance: tolerance, options: nil, action) }
    public func schedule(
        after date: SchedulerTimeType, interval: SchedulerTimeType.Stride, _ action: @escaping () -> Void
    ) -> any Cancellable {
        schedule(after: date, interval: interval, tolerance: minimumTolerance, options: nil, action)
    }
    public func schedule(
        after date: SchedulerTimeType, interval: SchedulerTimeType.Stride, tolerance: SchedulerTimeType.Stride,
        _ action: @escaping () -> Void
    ) -> any Cancellable { schedule(after: date, interval: interval, tolerance: tolerance, options: nil, action) }
}

func _later(_ s: Double, _ f: @escaping () -> Void) {
    let b = Ref(f)
    nonisolated(unsafe) let u = b
    Task { @MainActor in
        if s > 0 { try? await Task.sleep(for: .seconds(s)) }
        u.v()
    }
}

/// Calls something again and again until it is cancelled.
private func repeating(after start: Double, every interval: Double, _ f: @escaping () -> Void) -> any Cancellable {
    nonisolated(unsafe) let f = f
    let task = Task { @MainActor in
        try? await Task.sleep(for: .seconds(max(0, start)))
        while !Task.isCancelled {
            f()
            try? await Task.sleep(for: .seconds(max(0.001, interval)))
        }
    }
    return AnyCancellable { task.cancel() }
}

extension DispatchTimeInterval: SchedulerTimeIntervalConvertible {
    public static func seconds(_ s: Double) -> Self { .nanoseconds(Int(clamping: Int64(s * 1e9))) }
}

extension DispatchQueue: Scheduler {
    public struct SchedulerTimeType: Strideable, Hashable, Sendable {
        public var dispatchTime: DispatchTime
        public init(_ time: DispatchTime) { dispatchTime = time }
        public func distance(to other: Self) -> Stride { Stride(seconds: other.dispatchTime.at - dispatchTime.at) }
        public func advanced(by n: Stride) -> Self { Self(DispatchTime(at: dispatchTime.at + n.time)) }

        public struct Stride: SchedulerTimeIntervalConvertible, Comparable, SignedNumeric, Hashable, Sendable,
            ExpressibleByFloatLiteral
        {
            var time: Double
            /// In nanoseconds.
            public var magnitude: Int {
                get { Int(clamping: Int64(time * 1e9)) }
                set { time = Double(newValue) / 1e9 }
            }
            public var timeInterval: DispatchTimeInterval { .nanoseconds(magnitude) }
            init(seconds: Double) { time = seconds }
            public init(_ interval: DispatchTimeInterval) { time = interval.seconds }
            public init(integerLiteral v: Int) { time = Double(v) }
            public init(floatLiteral v: Double) { time = v }
            public init?<T: BinaryInteger>(exactly v: T) { time = Double(v) / 1e9 }
            public static func < (a: Self, b: Self) -> Bool { a.time < b.time }
            public static func + (a: Self, b: Self) -> Self { .init(seconds: a.time + b.time) }
            public static func - (a: Self, b: Self) -> Self { .init(seconds: a.time - b.time) }
            public static func * (a: Self, b: Self) -> Self { .init(seconds: a.time * b.time) }
            public static func += (a: inout Self, b: Self) { a = a + b }
            public static func -= (a: inout Self, b: Self) { a = a - b }
            public static func *= (a: inout Self, b: Self) { a = a * b }
            public static func seconds(_ s: Int) -> Self { .init(seconds: Double(s)) }
            public static func seconds(_ s: Double) -> Self { .init(seconds: s) }
            public static func milliseconds(_ n: Int) -> Self { .init(seconds: Double(n) / 1e3) }
            public static func microseconds(_ n: Int) -> Self { .init(seconds: Double(n) / 1e6) }
            public static func nanoseconds(_ n: Int) -> Self { .init(seconds: Double(n) / 1e9) }
        }
    }
    public struct SchedulerOptions {
        public var qos: DispatchQoS, flags: DispatchWorkItemFlags, group: DispatchGroup?
        public init(
            qos: DispatchQoS = .unspecified, flags: DispatchWorkItemFlags = [], group: DispatchGroup? = nil
        ) { (self.qos, self.flags, self.group) = (qos, flags, group) }
    }
    public var now: SchedulerTimeType { SchedulerTimeType(.now()) }
    public func schedule(options: SchedulerOptions?, _ action: @escaping () -> Void) {
        async(group: options?.group, execute: action)
    }
    public func schedule(
        after date: SchedulerTimeType, tolerance: SchedulerTimeType.Stride, options: SchedulerOptions?,
        _ action: @escaping () -> Void
    ) { _later(date.dispatchTime.wait, action) }
    public func schedule(
        after date: SchedulerTimeType, interval: SchedulerTimeType.Stride, tolerance: SchedulerTimeType.Stride,
        options: SchedulerOptions?, _ action: @escaping () -> Void
    ) -> any Cancellable { repeating(after: date.dispatchTime.wait, every: interval.time, action) }
}

/// The time of run loops and operation queues.
public struct _DateSchedulerTime<Owner>: Strideable, Hashable, Sendable {
    public var date: Date
    public init(_ date: Date) { self.date = date }
    public func distance(to other: Self) -> Stride { Stride(other.date.timeIntervalSince(date)) }
    public func advanced(by n: Stride) -> Self { Self(date.addingTimeInterval(n.timeInterval)) }

    public struct Stride: SchedulerTimeIntervalConvertible, Comparable, SignedNumeric, Hashable, Sendable,
        ExpressibleByFloatLiteral
    {
        public var timeInterval: TimeInterval
        public var magnitude: TimeInterval { timeInterval }
        public init(_ interval: TimeInterval) { timeInterval = interval }
        public init(integerLiteral v: TimeInterval) { timeInterval = v }
        public init(floatLiteral v: TimeInterval) { timeInterval = v }
        public init?<T: BinaryInteger>(exactly v: T) { timeInterval = Double(v) }
        public static func < (a: Self, b: Self) -> Bool { a.timeInterval < b.timeInterval }
        public static func + (a: Self, b: Self) -> Self { .init(a.timeInterval + b.timeInterval) }
        public static func - (a: Self, b: Self) -> Self { .init(a.timeInterval - b.timeInterval) }
        public static func * (a: Self, b: Self) -> Self { .init(a.timeInterval * b.timeInterval) }
        public static func += (a: inout Self, b: Self) { a = a + b }
        public static func -= (a: inout Self, b: Self) { a = a - b }
        public static func *= (a: inout Self, b: Self) { a = a * b }
        public static func seconds(_ s: Int) -> Self { .init(Double(s)) }
        public static func seconds(_ s: Double) -> Self { .init(s) }
        public static func milliseconds(_ n: Int) -> Self { .init(Double(n) / 1e3) }
        public static func microseconds(_ n: Int) -> Self { .init(Double(n) / 1e6) }
        public static func nanoseconds(_ n: Int) -> Self { .init(Double(n) / 1e9) }
    }
}
public struct _NoSchedulerOptions<Owner> {}

/// A scheduler whose time is a date.
public protocol _DateScheduler: Scheduler {}
extension _DateScheduler
where SchedulerTimeType == _DateSchedulerTime<Self>, SchedulerOptions == _NoSchedulerOptions<Self> {
    public var now: SchedulerTimeType { SchedulerTimeType(Date()) }
    public func schedule(options: SchedulerOptions?, _ action: @escaping () -> Void) { _later(0, action) }
    public func schedule(
        after date: SchedulerTimeType, tolerance: SchedulerTimeType.Stride, options: SchedulerOptions?,
        _ action: @escaping () -> Void
    ) { _later(date.date.timeIntervalSinceNow, action) }
    public func schedule(
        after date: SchedulerTimeType, interval: SchedulerTimeType.Stride, tolerance: SchedulerTimeType.Stride,
        options: SchedulerOptions?, _ action: @escaping () -> Void
    ) -> any Cancellable { repeating(after: date.date.timeIntervalSinceNow, every: interval.timeInterval, action) }
}
extension RunLoop: _DateScheduler {
    public typealias SchedulerTimeType = _DateSchedulerTime<RunLoop>
    public typealias SchedulerOptions = _NoSchedulerOptions<RunLoop>
}
extension OperationQueue: _DateScheduler {
    public typealias SchedulerTimeType = _DateSchedulerTime<OperationQueue>
    public typealias SchedulerOptions = _NoSchedulerOptions<OperationQueue>
}

/// Does everything at once.
public struct ImmediateScheduler: Scheduler {
    public static let shared = ImmediateScheduler()
    public struct SchedulerTimeType: Strideable, Sendable {
        let at: Int
        public func distance(to other: Self) -> Stride { Stride(other.at - at) }
        public func advanced(by n: Stride) -> Self { Self(at: at + n.magnitude) }
        public struct Stride: SchedulerTimeIntervalConvertible, Comparable, SignedNumeric, ExpressibleByFloatLiteral,
            Sendable
        {
            public var magnitude: Int
            public init(_ v: Int) { magnitude = v }
            public init(integerLiteral v: Int) { magnitude = v }
            public init(floatLiteral v: Double) { magnitude = Int(v) }
            public init?<T: BinaryInteger>(exactly v: T) { magnitude = Int(v) }
            public static func < (a: Self, b: Self) -> Bool { a.magnitude < b.magnitude }
            public static func + (a: Self, b: Self) -> Self { .init(a.magnitude + b.magnitude) }
            public static func - (a: Self, b: Self) -> Self { .init(a.magnitude - b.magnitude) }
            public static func * (a: Self, b: Self) -> Self { .init(a.magnitude * b.magnitude) }
            public static func += (a: inout Self, b: Self) { a = a + b }
            public static func -= (a: inout Self, b: Self) { a = a - b }
            public static func *= (a: inout Self, b: Self) { a = a * b }
            public static func seconds(_ s: Int) -> Self { .init(0) }
            public static func seconds(_ s: Double) -> Self { .init(0) }
            public static func milliseconds(_ n: Int) -> Self { .init(0) }
            public static func microseconds(_ n: Int) -> Self { .init(0) }
            public static func nanoseconds(_ n: Int) -> Self { .init(0) }
        }
    }
    public typealias SchedulerOptions = Never
    public var now: SchedulerTimeType { SchedulerTimeType(at: 0) }
    public func schedule(options: SchedulerOptions?, _ action: @escaping () -> Void) { action() }
    public func schedule(
        after date: SchedulerTimeType, tolerance: SchedulerTimeType.Stride, options: SchedulerOptions?,
        _ action: @escaping () -> Void
    ) { action() }
    public func schedule(
        after date: SchedulerTimeType, interval: SchedulerTimeType.Stride, tolerance: SchedulerTimeType.Stride,
        options: SchedulerOptions?, _ action: @escaping () -> Void
    ) -> any Cancellable {
        action()
        return AnyCancellable {}
    }
}
