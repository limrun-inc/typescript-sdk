public struct CombineIdentifier: Hashable, Sendable, CustomStringConvertible {
    private static nonisolated(unsafe) var count = 0
    private let value: Int
    public init() {
        Self.count += 1
        value = Self.count
    }
    public init(_ o: AnyObject) { value = ObjectIdentifier(o).hashValue }
    public var description: String { "0x" + String(value, radix: 16) }
}
public protocol CustomCombineIdentifierConvertible { var combineIdentifier: CombineIdentifier { get } }
extension CustomCombineIdentifierConvertible {
    public var combineIdentifier: CombineIdentifier { CombineIdentifier() }
}
extension CustomCombineIdentifierConvertible where Self: AnyObject {
    public var combineIdentifier: CombineIdentifier { CombineIdentifier(self) }
}

public protocol Subscription: Cancellable, CustomCombineIdentifierConvertible {
    func request(_ demand: Subscribers.Demand)
}

public enum Subscriptions {
    /// Does nothing, for a publisher that is over before it began.
    public static var empty: any Subscription { SubscriptionToRun<Never, Never> { _ in AnyCancellable {} } }
}

public protocol Subscriber<Input, Failure>: CustomCombineIdentifierConvertible {
    associatedtype Input
    associatedtype Failure: Error
    func receive(subscription: any Subscription)
    func receive(_ input: Input) -> Subscribers.Demand
    func receive(completion: Subscribers.Completion<Failure>)
}
extension Subscriber where Input == Void { public func receive() -> Subscribers.Demand { receive(()) } }

public enum Subscribers {
    public enum Completion<Failure: Error> { case finished, failure(Failure) }

    /// How many values a subscriber still wants.
    public struct Demand: Hashable, Comparable, Codable, Sendable, CustomStringConvertible {
        /// Nil when there is no limit.
        public let max: Int?
        public static let unlimited = Self(max: nil), none = Self(max: 0)
        public static func max(_ n: Int) -> Self {
            precondition(n >= 0, "A demand is not negative")
            return Self(max: n)
        }
        private init(max: Int?) { self.max = max }
        public var description: String { max.map { "max(\($0))" } ?? "unlimited" }

        private func with(_ other: Self, _ f: (Int, Int) -> Int) -> Self {
            guard let max, let more = other.max else { return .unlimited }
            return Self(max: Swift.max(0, f(max, more)))
        }
        public static func + (a: Self, b: Self) -> Self { a.with(b, +) }
        public static func + (a: Self, b: Int) -> Self { a + .max(b) }
        public static func += (a: inout Self, b: Self) { a = a + b }
        public static func += (a: inout Self, b: Int) { a = a + b }
        public static func - (a: Self, b: Self) -> Self { b.max == nil && a.max != nil ? .none : a.with(b, -) }
        public static func - (a: Self, b: Int) -> Self { a - .max(b) }
        public static func -= (a: inout Self, b: Self) { a = a - b }
        public static func -= (a: inout Self, b: Int) { a = a - b }
        public static func * (a: Self, b: Int) -> Self { a.with(.max(b), *) }
        public static func *= (a: inout Self, b: Int) { a = a * b }
        public static func < (a: Self, b: Self) -> Bool {
            guard let x = a.max else { return false }
            return b.max.map { x < $0 } ?? true
        }
        public static func < (a: Self, b: Int) -> Bool { a < .max(b) }
        public static func > (a: Self, b: Int) -> Bool { a > .max(b) }
        public static func <= (a: Self, b: Int) -> Bool { a <= .max(b) }
        public static func >= (a: Self, b: Int) -> Bool { a >= .max(b) }
        public static func == (a: Self, b: Int) -> Bool { a.max == b }
        public static func != (a: Self, b: Int) -> Bool { a.max != b }
    }
}

public struct AnySubscriber<Input, Failure: Error>: Subscriber {
    public let combineIdentifier: CombineIdentifier
    private let started: ((any Subscription) -> Void)?, got: ((Input) -> Subscribers.Demand)?,
        ended: ((Subscribers.Completion<Failure>) -> Void)?
    public init<S: Subscriber>(_ s: S) where S.Input == Input, S.Failure == Failure {
        combineIdentifier = s.combineIdentifier
        (started, got, ended) = (s.receive(subscription:), s.receive(_:), s.receive(completion:))
    }
    public init(
        receiveSubscription: ((any Subscription) -> Void)? = nil,
        receiveValue: ((Input) -> Subscribers.Demand)? = nil,
        receiveCompletion: ((Subscribers.Completion<Failure>) -> Void)? = nil
    ) {
        combineIdentifier = CombineIdentifier()
        (started, got, ended) = (receiveSubscription, receiveValue, receiveCompletion)
    }
    public func receive(subscription: any Subscription) { started?(subscription) }
    public func receive(_ input: Input) -> Subscribers.Demand { got?(input) ?? .none }
    public func receive(completion: Subscribers.Completion<Failure>) { ended?(completion) }
}

/// Starts a publisher of ours when a subscriber first asks for something. What comes before it asks for more waits.
private final class SubscriptionToRun<Output, Failure: Error>: Subscription {
    private var start: ((SubscriptionToRun) -> AnyCancellable)?
    private var source: AnyCancellable?
    private var wanted = Subscribers.Demand.none
    private var waiting: [Output] = []
    private var end: Subscribers.Completion<Failure>?
    private var isSending = false
    var got: ((Output) -> Subscribers.Demand)?
    var ended: ((Subscribers.Completion<Failure>) -> Void)?

    init(_ start: @escaping (SubscriptionToRun) -> AnyCancellable) { self.start = start }

    func request(_ demand: Subscribers.Demand) {
        wanted += demand
        guard demand > .none else { return }
        if let start {
            self.start = nil
            let source = start(self)
            if ended == nil { source.cancel() } else { self.source = source }
        }
        send()
    }
    func add(_ x: Output) {
        waiting.append(x)
        send()
    }
    func finish(_ c: Subscribers.Completion<Failure>) {
        end = end ?? c
        send()
    }
    private func send() {
        if isSending { return }
        isSending = true
        while wanted > .none, !waiting.isEmpty, let got {
            wanted -= 1
            wanted += got(waiting.removeFirst())
        }
        isSending = false
        if waiting.isEmpty, let end, let ended {
            cancel()
            ended(end)
        }
    }
    func cancel() {
        (start, got, ended, waiting) = (nil, nil, nil, [])
        source?.cancel()
        source = nil
    }
}

extension Publisher {
    // A publisher has one of these two: ours have `_run`, and those of an app have `receive`.
    public func _run(
        _ v: @escaping (Output) -> Void, _ d: @escaping (Subscribers.Completion<Failure>) -> Void
    ) -> AnyCancellable {
        var subscription: (any Subscription)?
        var isOver = false
        receive(
            subscriber: AnySubscriber(
                receiveSubscription: {
                    subscription = $0
                    $0.request(.unlimited)
                },
                receiveValue: {
                    if !isOver { v($0) }
                    return .none
                },
                receiveCompletion: {
                    if isOver { return }
                    isOver = true
                    subscription = nil
                    d($0)
                }))
        return AnyCancellable {
            isOver = true
            subscription?.cancel()
            subscription = nil
        }
    }
    public func receive<S: Subscriber>(subscriber: S) where S.Input == Output, S.Failure == Failure {
        let subscription = SubscriptionToRun<Output, Failure> { [_run] in _run($0.add, $0.finish) }
        subscription.got = subscriber.receive(_:)
        subscription.ended = subscriber.receive(completion:)
        subscriber.receive(subscription: subscription)
    }
    public func subscribe<S: Subscriber>(_ subscriber: S) where S.Input == Output, S.Failure == Failure {
        receive(subscriber: subscriber)
    }
}

/// Sends nothing until it is connected.
public protocol ConnectablePublisher<Output, Failure>: Publisher { func connect() -> any Cancellable }
extension ConnectablePublisher {
    public func autoconnect() -> Publishers.Autoconnect<Self> { Publishers.Autoconnect(upstream: self) }
}

extension Publishers {
    /// Connects a publisher for the first subscriber, and disconnects it after the last one.
    public final class Autoconnect<Upstream: ConnectablePublisher>: Publisher {
        public typealias Output = Upstream.Output
        public typealias Failure = Upstream.Failure
        public let upstream: Upstream
        private var count = 0, connection: (any Cancellable)?
        public init(upstream: Upstream) { self.upstream = upstream }
        public func _run(
            _ v: @escaping (Output) -> Void, _ d: @escaping (Subscribers.Completion<Failure>) -> Void
        ) -> AnyCancellable {
            let source = upstream._run(v, d)
            count += 1
            if count == 1 { connection = upstream.connect() }
            return AnyCancellable {
                source.cancel()
                self.count -= 1
                if self.count == 0 {
                    self.connection?.cancel()
                    self.connection = nil
                }
            }
        }
    }
}
