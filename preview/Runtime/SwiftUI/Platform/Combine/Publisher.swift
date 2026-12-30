public protocol Publisher<Output, Failure> {
    associatedtype Output
    associatedtype Failure: Error
    func _run(_ v: @escaping (Output) -> Void, _ d: @escaping (Subscribers.Completion<Failure>) -> Void)
        -> AnyCancellable
    func receive<S: Subscriber>(subscriber: S) where S.Input == Output, S.Failure == Failure
}

public struct AnyPublisher<Output, Failure: Error>: Publisher {
    let r: (@escaping (Output) -> Void, @escaping (Subscribers.Completion<Failure>) -> Void) -> AnyCancellable
    init(
        _ r:
            @escaping (@escaping (Output) -> Void, @escaping (Subscribers.Completion<Failure>) -> Void) ->
            AnyCancellable
    ) { self.r = r }
    public init<P: Publisher>(_ p: P) where P.Output == Output, P.Failure == Failure { r = p._run }
    public func _run(_ v: @escaping (Output) -> Void, _ d: @escaping (Subscribers.Completion<Failure>) -> Void)
        -> AnyCancellable
    { r(v, d) }
}

extension Publisher {
    func lift<T>(_ f: @escaping (Output, @escaping (T) -> Void) -> Void) -> AnyPublisher<T, Failure> {
        let r = _run
        return .init { v, d in r({ f($0, v) }, d) }
    }
    public func sink(
        receiveCompletion d: @escaping (Subscribers.Completion<Failure>) -> Void,
        receiveValue v: @escaping (Output) -> Void
    ) -> AnyCancellable {
        // Nothing comes after the end.
        var isOver = false
        return _run({ if !isOver { v($0) } }) {
            if isOver { return }
            isOver = true
            d($0)
        }
    }
    public func sink(receiveValue v: @escaping (Output) -> Void) -> AnyCancellable where Failure == Never {
        _run(v, { _ in })
    }
    public func assign<R: AnyObject>(to kp: ReferenceWritableKeyPath<R, Output>, on o: R) -> AnyCancellable
    where Failure == Never { sink { o[keyPath: kp] = $0 } }
    public func assign(to p: inout Published<Output>.Publisher) where Failure == Never {
        let b = p.b
        b.keep.append(sink { b.set($0) })
    }
    public func eraseToAnyPublisher() -> AnyPublisher<Output, Failure> { .init(self) }
    public func map<T>(_ f: @escaping (Output) -> T) -> Publishers.Map<Self, T> { .init(upstream: self, transform: f) }
    public func map<T>(_ path: KeyPath<Output, T>) -> Publishers.Map<Self, T> { map { $0[keyPath: path] } }
    public func compactMap<T>(_ f: @escaping (Output) -> T?) -> AnyPublisher<T, Failure> {
        lift { if let x = f($0) { $1(x) } }
    }
    public func filter(_ f: @escaping (Output) -> Bool) -> AnyPublisher<Output, Failure> {
        lift { if f($0) { $1($0) } }
    }
    public func dropFirst(_ n: Int = 1) -> AnyPublisher<Output, Failure> {
        let r = _run
        return .init { v, d in
            var k = 0
            return r(
                {
                    k += 1
                    if k > n { v($0) }
                }, d)
        }
    }
    public func prefix(_ n: Int) -> AnyPublisher<Output, Failure> {
        let r = _run
        return .init { v, d in
            var k = 0
            return r(
                {
                    k += 1
                    if k <= n { v($0) }
                    if k == n { d(.finished) }
                }, d)
        }
    }
    public func removeDuplicates() -> AnyPublisher<Output, Failure> where Output: Equatable {
        let r = _run
        return .init { v, d in
            var l: Output?
            return r(
                {
                    if l != $0 {
                        l = $0
                        v($0)
                    }
                }, d)
        }
    }
    public func scan<T>(_ i: T, _ f: @escaping (T, Output) -> T) -> AnyPublisher<T, Failure> {
        let r = _run
        return .init { v, d in
            var a = i
            return r(
                {
                    a = f(a, $0)
                    v(a)
                }, d)
        }
    }
    public func receive<S: Scheduler>(on s: S, options: S.SchedulerOptions? = nil) -> AnyPublisher<Output, Failure> {
        let r = _run
        return .init { v, d in
            r({ x in s.schedule(options: options) { v(x) } }, { x in s.schedule(options: options) { d(x) } })
        }
    }
    public func subscribe<S: Scheduler>(on s: S, options: S.SchedulerOptions? = nil) -> AnyPublisher<Output, Failure> {
        eraseToAnyPublisher()
    }
    /// Passes a value on when no other one came for a while. The last one still arrives before the end.
    public func debounce<S: Scheduler>(
        for t: S.SchedulerTimeType.Stride, scheduler s: S, options: S.SchedulerOptions? = nil
    ) -> AnyPublisher<Output, Failure> {
        let r = _run
        return .init { v, d in
            var waiting: Output?
            var count = 0
            return r(
                { x in
                    count += 1
                    waiting = x
                    let mine = count
                    s.schedule(after: s.now.advanced(by: t), tolerance: s.minimumTolerance, options: options) {
                        guard mine == count, let x = waiting else { return }
                        waiting = nil
                        v(x)
                    }
                },
                { end in
                    s.schedule(options: options) {
                        if case .finished = end, let x = waiting { v(x) }
                        waiting = nil
                        d(end)
                    }
                })
        }
    }
    /// Passes on the first value at once. Of those that come too soon after it, the latest or the first one follows.
    public func throttle<S: Scheduler>(
        for t: S.SchedulerTimeType.Stride, scheduler s: S, latest: Bool
    ) -> AnyPublisher<Output, Failure> {
        let r = _run
        return .init { v, d in
            var last: S.SchedulerTimeType?
            var waiting: Output?
            return r(
                { x in
                    let now = s.now
                    if waiting != nil {
                        if latest { waiting = x }
                    } else if let last, last.distance(to: now) < t {
                        waiting = x
                        s.schedule(after: last.advanced(by: t)) { [when = last.advanced(by: t)] in
                            guard let x = waiting else { return }
                            waiting = nil
                            setLast(when)
                            v(x)
                        }
                    } else {
                        last = now
                        v(x)
                    }
                    func setLast(_ time: S.SchedulerTimeType) { last = time }
                },
                {
                    if case .finished = $0, let x = waiting { v(x) }
                    waiting = nil
                    d($0)
                })
        }
    }
    public func delay<S: Scheduler>(
        for t: S.SchedulerTimeType.Stride, tolerance: S.SchedulerTimeType.Stride? = nil, scheduler s: S,
        options: S.SchedulerOptions? = nil
    ) -> AnyPublisher<Output, Failure> {
        let r = _run
        return .init { v, d in
            func later(_ f: @escaping () -> Void) {
                s.schedule(
                    after: s.now.advanced(by: t), tolerance: tolerance ?? s.minimumTolerance, options: options, f)
            }
            return r({ x in later { v(x) } }, { x in later { d(x) } })
        }
    }
    public func handleEvents(
        receiveSubscription started: ((any Subscription) -> Void)? = nil, receiveOutput f: ((Output) -> Void)? = nil,
        receiveCompletion ended: ((Subscribers.Completion<Failure>) -> Void)? = nil,
        receiveCancel cancelled: (() -> Void)? = nil,
        receiveRequest: ((Subscribers.Demand) -> Void)? = nil
    ) -> AnyPublisher<Output, Failure> {
        let r = _run
        return .init { v, d in
            var isOver = false
            started?(Subscriptions.empty)
            receiveRequest?(.unlimited)
            let source = r(
                {
                    f?($0)
                    v($0)
                },
                {
                    isOver = true
                    ended?($0)
                    d($0)
                })
            return AnyCancellable {
                if !isOver { cancelled?() }
                source.cancel()
            }
        }
    }
    public func replaceError(with x: Output) -> AnyPublisher<Output, Never> {
        let r = _run
        return .init { v, d in
            r(v) {
                if case .failure = $0 { v(x) }
                d(.finished)
            }
        }
    }
    public func mapError<E: Error>(_ f: @escaping (Failure) -> E) -> AnyPublisher<Output, E> {
        let r = _run
        return .init { v, d in
            r(v) {
                switch $0 {
                case .finished: d(.finished)
                case .failure(let e): d(.failure(f(e)))
                }
            }
        }
    }
    public func decode<T: Decodable, C: TopLevelDecoder>(type: T.Type, decoder: C) -> AnyPublisher<T, any Error>
    where Output == C.Input {
        let r = _run
        return .init { v, d in
            r(
                { do { v(try decoder.decode(type, from: $0)) } catch { d(.failure(error)) } },
                {
                    switch $0 {
                    case .finished: d(.finished)
                    case .failure(let e): d(.failure(e))
                    }
                })
        }
    }
    public func flatMap<P: Publisher>(_ f: @escaping (Output) -> P) -> AnyPublisher<P.Output, Failure>
    where P.Failure == Failure { flatMap(maxPublishers: .unlimited, f) }
    /// It is over when this publisher and all that came from it are.
    public func flatMap<P: Publisher>(maxPublishers: Subscribers.Demand, _ f: @escaping (Output) -> P)
        -> AnyPublisher<P.Output, Failure>
    where P.Failure == Failure {
        let r = _run
        return .init { v, d in
            var keep: [AnyCancellable] = []
            var running = 1
            func end(_ c: Subscribers.Completion<Failure>) {
                running -= 1
                if case .failure = c { d(c) } else if running == 0 { d(.finished) }
            }
            let c = r(
                {
                    running += 1
                    keep.append(f($0)._run(v, end))
                }, end)
            return AnyCancellable {
                c.cancel()
                keep = []
            }
        }
    }
    public func flatMap<P: Publisher>(_ f: @escaping (Output) -> P) -> AnyPublisher<P.Output, P.Failure>
    where Failure == Never, P.Failure: Error { setFailureType(to: P.Failure.self).flatMap(f) }
    public func merge<P: Publisher>(with p: P) -> AnyPublisher<Output, Failure>
    where P.Output == Output, P.Failure == Failure {
        let a = _run
        return .init { v, d in
            let x = a(v, d)
            let y = p._run(v, d)
            return AnyCancellable {
                x.cancel()
                y.cancel()
            }
        }
    }
    public func combineLatest<P: Publisher>(_ p: P) -> AnyPublisher<(Output, P.Output), Failure>
    where P.Failure == Failure {
        let a = _run
        return .init { v, d in
            var l: Output?
            var m: P.Output?
            let go = { if let l, let m { v((l, m)) } }
            let x = a(
                {
                    l = $0
                    go()
                }, d)
            let y = p._run(
                {
                    m = $0
                    go()
                }, d)
            return AnyCancellable {
                x.cancel()
                y.cancel()
            }
        }
    }
}
