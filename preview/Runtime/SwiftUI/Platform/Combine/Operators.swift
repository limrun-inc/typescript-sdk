/// The operators that apps use less often. `Publisher.swift` has the common ones.
extension Publisher {
    /// Passes values through a function that may fail, and ends with its error.
    private func trying<T>(_ f: @escaping (Output, (T) -> Void) throws -> Void) -> AnyPublisher<T, any Error> {
        let r = _run
        return .init { v, d in
            var isOver = false
            return r(
                {
                    guard !isOver else { return }
                    do { try f($0, v) } catch {
                        isOver = true
                        d(.failure(error))
                    }
                },
                {
                    guard !isOver else { return }
                    switch $0 {
                    case .finished: d(.finished)
                    case .failure(let e): d(.failure(e))
                    }
                })
        }
    }
    public func tryMap<T>(_ f: @escaping (Output) throws -> T) -> AnyPublisher<T, any Error> {
        trying { $1(try f($0)) }
    }
    public func tryCompactMap<T>(_ f: @escaping (Output) throws -> T?) -> AnyPublisher<T, any Error> {
        trying { if let x = try f($0) { $1(x) } }
    }
    public func tryFilter(_ f: @escaping (Output) throws -> Bool) -> AnyPublisher<Output, any Error> {
        trying { if try f($0) { $1($0) } }
    }

    /// Goes on with another publisher after an error.
    public func `catch`<P: Publisher>(_ f: @escaping (Failure) -> P) -> AnyPublisher<Output, P.Failure>
    where P.Output == Output {
        let r = _run
        return .init { v, d in
            var after: AnyCancellable?
            let first = r(v) {
                switch $0 {
                case .finished: d(.finished)
                case .failure(let e): after = f(e)._run(v, d)
                }
            }
            return AnyCancellable {
                first.cancel()
                after?.cancel()
            }
        }
    }
    public func tryCatch<P: Publisher>(_ f: @escaping (Failure) throws -> P) -> AnyPublisher<Output, any Error>
    where P.Output == Output {
        self.catch { e -> AnyPublisher<Output, any Error> in
            do { return try f(e).mapError { $0 }.eraseToAnyPublisher() } catch {
                return Fail(error: error).eraseToAnyPublisher()
            }
        }
    }
    public func retry(_ times: Int) -> AnyPublisher<Output, Failure> {
        let me = eraseToAnyPublisher()
        return times <= 0 ? me : me.catch { _ in me.retry(times - 1) }
    }

    /// Gathers everything and passes one value on at the end.
    public func reduce<T>(_ start: T, _ f: @escaping (T, Output) -> T) -> AnyPublisher<T, Failure> {
        let r = _run
        return .init { v, d in
            var all = start
            return r({ all = f(all, $0) }) {
                if case .finished = $0 { v(all) }
                d($0)
            }
        }
    }
    public func collect() -> AnyPublisher<[Output], Failure> { reduce([]) { $0 + [$1] } }
    public func count() -> AnyPublisher<Int, Failure> { reduce(0) { n, _ in n + 1 } }
    public func allSatisfy(_ f: @escaping (Output) -> Bool) -> AnyPublisher<Bool, Failure> {
        reduce(true) { $0 && f($1) }
    }
    public func last() -> AnyPublisher<Output, Failure> { reduce(nil) { $1 }.compactMap { $0 } }
    public func ignoreOutput() -> AnyPublisher<Never, Failure> { lift { _, _ in } }
    public func collect(_ size: Int) -> AnyPublisher<[Output], Failure> {
        let r = _run
        return .init { v, d in
            var some: [Output] = []
            return r(
                {
                    some.append($0)
                    guard some.count == size else { return }
                    let full = some
                    some = []
                    v(full)
                },
                {
                    if case .finished = $0, !some.isEmpty { v(some) }
                    d($0)
                })
        }
    }

    /// Passes values on until the function says no, and ends there.
    public func prefix(while f: @escaping (Output) -> Bool) -> AnyPublisher<Output, Failure> {
        let r = _run
        return .init { v, d in
            var isOver = false
            return r(
                {
                    guard !isOver else { return }
                    if f($0) { return v($0) }
                    isOver = true
                    d(.finished)
                }, { if !isOver { d($0) } })
        }
    }
    public func drop(while f: @escaping (Output) -> Bool) -> AnyPublisher<Output, Failure> {
        let r = _run
        return .init { v, d in
            var isDropping = true
            return r(
                {
                    isDropping = isDropping && f($0)
                    if !isDropping { v($0) }
                }, d)
        }
    }
    public func first() -> AnyPublisher<Output, Failure> { prefix(1) }
    public func first(where f: @escaping (Output) -> Bool) -> AnyPublisher<Output, Failure> { filter(f).prefix(1) }
    public func removeDuplicates(by same: @escaping (Output, Output) -> Bool) -> AnyPublisher<Output, Failure> {
        let r = _run
        return .init { v, d in
            var last: Output?
            return r(
                {
                    if let last, same(last, $0) { return }
                    last = $0
                    v($0)
                }, d)
        }
    }

    public func replaceNil<T>(with x: T) -> AnyPublisher<T, Failure> where Output == T? {
        map { $0 ?? x }.eraseToAnyPublisher()
    }
    public func replaceEmpty(with x: Output) -> AnyPublisher<Output, Failure> {
        let r = _run
        return .init { v, d in
            var isEmpty = true
            return r(
                {
                    isEmpty = false
                    v($0)
                },
                {
                    if isEmpty, case .finished = $0 { v(x) }
                    d($0)
                })
        }
    }

    public func append<P: Publisher>(_ next: P) -> AnyPublisher<Output, Failure>
    where P.Output == Output, P.Failure == Failure {
        let r = _run
        return .init { v, d in
            var after: AnyCancellable?
            let first = r(v) { if case .finished = $0 { after = next._run(v, d) } else { d($0) } }
            return AnyCancellable {
                first.cancel()
                after?.cancel()
            }
        }
    }
    public func append(_ values: Output...) -> AnyPublisher<Output, Failure> {
        append(Publishers.Sequence<[Output], Failure>(sequence: values))
    }
    public func prepend<P: Publisher>(_ before: P) -> AnyPublisher<Output, Failure>
    where P.Output == Output, P.Failure == Failure { before.append(self) }
    public func prepend(_ values: Output...) -> AnyPublisher<Output, Failure> {
        Publishers.Sequence<[Output], Failure>(sequence: values).append(self)
    }

    public func zip<P: Publisher>(_ other: P) -> AnyPublisher<(Output, P.Output), Failure> where P.Failure == Failure {
        let r = _run
        return .init { v, d in
            var left: [Output] = []
            var right: [P.Output] = []
            var isLeftOver = false
            var isRightOver = false
            var isOver = false
            func end(_ c: Subscribers.Completion<Failure>) {
                if isOver { return }
                isOver = true
                d(c)
            }
            func pair() {
                while !left.isEmpty, !right.isEmpty, !isOver { v((left.removeFirst(), right.removeFirst())) }
                if (isLeftOver && left.isEmpty) || (isRightOver && right.isEmpty) { end(.finished) }
            }
            let a = r(
                {
                    left.append($0)
                    pair()
                },
                {
                    if case .failure = $0 { return end($0) }
                    isLeftOver = true
                    pair()
                })
            let b = other._run(
                {
                    right.append($0)
                    pair()
                },
                {
                    if case .failure = $0 { return end($0) }
                    isRightOver = true
                    pair()
                })
            return AnyCancellable {
                a.cancel()
                b.cancel()
            }
        }
    }
    public func zip<P: Publisher, T>(_ other: P, _ f: @escaping (Output, P.Output) -> T) -> AnyPublisher<T, Failure>
    where P.Failure == Failure { zip(other).map(f).eraseToAnyPublisher() }
    public func zip<P: Publisher, Q: Publisher>(_ p: P, _ q: Q) -> AnyPublisher<(Output, P.Output, Q.Output), Failure>
    where P.Failure == Failure, Q.Failure == Failure { zip(p).zip(q).map { ($0.0, $0.1, $1) }.eraseToAnyPublisher() }

    public func combineLatest<P: Publisher, T>(_ p: P, _ f: @escaping (Output, P.Output) -> T)
        -> AnyPublisher<T, Failure>
    where P.Failure == Failure { combineLatest(p).map(f).eraseToAnyPublisher() }
    public func combineLatest<P: Publisher, Q: Publisher>(_ p: P, _ q: Q)
        -> AnyPublisher<(Output, P.Output, Q.Output), Failure>
    where P.Failure == Failure, Q.Failure == Failure {
        combineLatest(p).combineLatest(q).map { ($0.0, $0.1, $1) }.eraseToAnyPublisher()
    }
    public func combineLatest<P: Publisher, Q: Publisher, R: Publisher>(_ p: P, _ q: Q, _ r: R)
        -> AnyPublisher<(Output, P.Output, Q.Output, R.Output), Failure>
    where P.Failure == Failure, Q.Failure == Failure, R.Failure == Failure {
        combineLatest(p, q).combineLatest(r).map { ($0.0, $0.1, $0.2, $1) }.eraseToAnyPublisher()
    }

    /// Follows only the newest of the publishers it gets.
    public func switchToLatest() -> Publishers.SwitchToLatest<Output, Self>
    where Output: Publisher, Output.Failure == Failure { .init(upstream: self) }

    /// Runs this publisher once for all who listen.
    public func share() -> AnyPublisher<Output, Failure> {
        let r = _run
        let shared = PassthroughSubject<Output, Failure>()
        var listeners = 0
        var source: AnyCancellable?
        return .init { v, d in
            let me = shared._run(v, d)
            listeners += 1
            if listeners == 1 { source = r({ shared.send($0) }, { shared.send(completion: $0) }) }
            return AnyCancellable {
                me.cancel()
                listeners -= 1
                if listeners == 0 { source = nil }
            }
        }
    }
    public func subscribe<S: Subject>(_ s: S) -> AnyCancellable where S.Output == Output, S.Failure == Failure {
        sink(receiveCompletion: { s.send(completion: $0) }, receiveValue: { s.send($0) })
    }
    public func setFailureType<E: Error>(to: E.Type) -> AnyPublisher<Output, E> where Failure == Never {
        let r = _run
        return .init { v, d in r(v) { _ in d(.finished) } }
    }
    public func assertNoFailure(_ prefix: String = "") -> AnyPublisher<Output, Never> {
        let r = _run
        return .init { v, d in
            r(v) {
                if case .failure(let e) = $0 { fatalError("\(prefix)\(e)") }
                d(.finished)
            }
        }
    }
    public func encode<C: TopLevelEncoder>(encoder: C) -> AnyPublisher<C.Output, any Error> where Output: Encodable {
        tryMap { try encoder.encode($0) }
    }
    public func print(_ prefix: String = "") -> AnyPublisher<Output, Failure> {
        let start = prefix.isEmpty ? "" : prefix + ": "
        return handleEvents(
            receiveOutput: { Swift.print("\(start)receive value: (\($0))") },
            receiveCompletion: {
                switch $0 {
                case .finished: Swift.print("\(start)receive finished")
                case .failure(let e): Swift.print("\(start)receive error: (\(e))")
                }
            }, receiveCancel: { Swift.print("\(start)receive cancel") })
    }
}

/// `JSONEncoder` and `PropertyListEncoder`, which share no protocol of their own.
public protocol TopLevelEncoder {
    associatedtype Output
    func encode<T: Encodable>(_ value: T) throws -> Output
}
public protocol TopLevelDecoder {
    associatedtype Input
    func decode<T: Decodable>(_ type: T.Type, from: Input) throws -> T
}
extension JSONDecoder: TopLevelDecoder { public typealias Input = Data }
extension PropertyListDecoder: TopLevelDecoder { public typealias Input = Data }
extension JSONEncoder: TopLevelEncoder {}
extension PropertyListEncoder: TopLevelEncoder {}

public struct Deferred<P: Publisher>: Publisher {
    let make: () -> P
    public init(createPublisher: @escaping () -> P) { make = createPublisher }
    public func _run(
        _ v: @escaping (P.Output) -> Void, _ d: @escaping (Subscribers.Completion<P.Failure>) -> Void
    ) -> AnyCancellable { make()._run(v, d) }
}

extension Publishers {
    public struct Sequence<Elements: Swift.Sequence, Failure: Error>: Publisher {
        public typealias Output = Elements.Element
        public let sequence: Elements
        public init(sequence: Elements) { self.sequence = sequence }
        public func _run(
            _ v: @escaping (Output) -> Void, _ d: @escaping (Subscribers.Completion<Failure>) -> Void
        ) -> AnyCancellable {
            sequence.forEach(v)
            d(.finished)
            return AnyCancellable {}
        }
    }
    public struct MergeMany<Upstream: Publisher>: Publisher {
        public typealias Output = Upstream.Output
        public typealias Failure = Upstream.Failure
        public let publishers: [Upstream]
        public init(_ upstream: Upstream...) { publishers = upstream }
        public init<S: Swift.Sequence>(_ upstream: S) where S.Element == Upstream { publishers = Array(upstream) }
        public func _run(
            _ v: @escaping (Output) -> Void, _ d: @escaping (Subscribers.Completion<Failure>) -> Void
        ) -> AnyCancellable {
            var left = publishers.count
            if left == 0 { d(.finished) }
            let all = publishers.map {
                $0._run(v) {
                    left -= 1
                    if case .failure = $0 { d($0) } else if left == 0 { d(.finished) }
                }
            }
            return AnyCancellable { all.forEach { $0.cancel() } }
        }
    }
    public static func CombineLatest3<A: Publisher, B: Publisher, C: Publisher>(_ a: A, _ b: B, _ c: C)
        -> AnyPublisher<(A.Output, B.Output, C.Output), A.Failure>
    where A.Failure == B.Failure, B.Failure == C.Failure { a.combineLatest(b, c) }
    public static func CombineLatest4<A: Publisher, B: Publisher, C: Publisher, D: Publisher>(
        _ a: A, _ b: B, _ c: C, _ d: D
    ) -> AnyPublisher<(A.Output, B.Output, C.Output, D.Output), A.Failure>
    where A.Failure == B.Failure, B.Failure == C.Failure, C.Failure == D.Failure { a.combineLatest(b, c, d) }
    public static func Zip<A: Publisher, B: Publisher>(_ a: A, _ b: B) -> AnyPublisher<
        (A.Output, B.Output), A.Failure
    > where A.Failure == B.Failure { a.zip(b) }
    public static func Zip3<A: Publisher, B: Publisher, C: Publisher>(_ a: A, _ b: B, _ c: C)
        -> AnyPublisher<(A.Output, B.Output, C.Output), A.Failure>
    where A.Failure == B.Failure, B.Failure == C.Failure { a.zip(b, c) }
    public static func Merge<A: Publisher, B: Publisher>(_ a: A, _ b: B) -> AnyPublisher<A.Output, A.Failure>
    where A.Output == B.Output, A.Failure == B.Failure { a.merge(with: b) }
}
