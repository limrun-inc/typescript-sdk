extension Timer {
    public final class TimerPublisher: ConnectablePublisher {
        public typealias Output = Date
        public typealias Failure = Never
        let every: Double
        let s = PassthroughSubject<Date, Never>()
        var t: Task<Void, Never>?
        init(_ e: Double) { every = e }
        public func _run(_ v: @escaping (Date) -> Void, _ d: @escaping (Subscribers.Completion<Never>) -> Void)
            -> AnyCancellable
        { s._run(v, d) }
        public func connect() -> any Cancellable {
            nonisolated(unsafe) let me = self
            t = Task { @MainActor in
                while !Task.isCancelled {
                    try? await Task.sleep(for: .seconds(me.every))
                    if !Task.isCancelled { me.s.send(Date()) }
                }
            }
            return AnyCancellable { self.t?.cancel() }
        }
    }
    public static func publish(every: TimeInterval, tolerance: TimeInterval? = nil, on: RunLoop, in: RunLoop.Mode)
        -> TimerPublisher
    { TimerPublisher(every) }
}

extension NotificationCenter {
    public func publisher(for n: Notification.Name, object: AnyObject? = nil) -> AnyPublisher<Notification, Never> {
        .init { v, _ in
            let t = self.addObserver(forName: n, object: object, queue: nil, using: v)
            return AnyCancellable { self.removeObserver(t) }
        }
    }
}
