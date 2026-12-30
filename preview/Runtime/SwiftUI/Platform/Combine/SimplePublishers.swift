public struct Just<Output>: Publisher {
    public typealias Failure = Never
    let v: Output
    public init(_ v: Output) { self.v = v }
    public func _run(_ f: @escaping (Output) -> Void, _ d: @escaping (Subscribers.Completion<Never>) -> Void)
        -> AnyCancellable
    {
        f(v)
        d(.finished)
        return AnyCancellable {}
    }
}

public struct Empty<Output, Failure: Error>: Publisher {
    public init() {}
    public func _run(_ f: @escaping (Output) -> Void, _ d: @escaping (Subscribers.Completion<Failure>) -> Void)
        -> AnyCancellable
    {
        d(.finished)
        return AnyCancellable {}
    }
}

public struct Fail<Output, Failure: Error>: Publisher {
    let e: Failure
    public init(error: Failure) { e = error }
    public func _run(_ f: @escaping (Output) -> Void, _ d: @escaping (Subscribers.Completion<Failure>) -> Void)
        -> AnyCancellable
    {
        d(.failure(e))
        return AnyCancellable {}
    }
}

public final class Future<Output, Failure: Error>: Publisher {
    public typealias Promise = (Result<Output, Failure>) -> Void
    var r: Result<Output, Failure>?, w: [(Result<Output, Failure>) -> Void] = []
    public init(_ f: @escaping (@escaping Promise) -> Void) {
        f { x in
            self.r = x
            self.w.forEach { $0(x) }
            self.w = []
        }
    }
    public func _run(_ f: @escaping (Output) -> Void, _ d: @escaping (Subscribers.Completion<Failure>) -> Void)
        -> AnyCancellable
    {
        let g: (Result<Output, Failure>) -> Void = {
            switch $0 {
            case .success(let v):
                f(v)
                d(.finished)
            case .failure(let e): d(.failure(e))
            }
        }
        if let r { g(r) } else { w.append(g) }
        return AnyCancellable {}
    }
}

extension Sequence {
    public var publisher: AnyPublisher<Element, Never> {
        let a = Array(self)
        return .init { v, d in
            a.forEach(v)
            d(.finished)
            return AnyCancellable {}
        }
    }
}

public enum Publishers {
    public static func CombineLatest<A: Publisher, B: Publisher>(_ a: A, _ b: B) -> AnyPublisher<
        (A.Output, B.Output), A.Failure
    > where A.Failure == B.Failure { a.combineLatest(b) }

    public struct Map<Upstream: Publisher, Output>: Publisher {
        public typealias Failure = Upstream.Failure
        public let upstream: Upstream, transform: (Upstream.Output) -> Output
        public init(upstream: Upstream, transform: @escaping (Upstream.Output) -> Output) {
            self.upstream = upstream
            self.transform = transform
        }
        public func _run(_ v: @escaping (Output) -> Void, _ d: @escaping (Subscribers.Completion<Failure>) -> Void)
            -> AnyCancellable
        { upstream._run({ [transform] in v(transform($0)) }, d) }
    }

    /// Passes on what the newest publisher sends.
    public struct SwitchToLatest<P: Publisher, Upstream: Publisher>: Publisher
    where Upstream.Output == P, P.Failure == Upstream.Failure {
        public typealias Output = P.Output
        public typealias Failure = P.Failure
        public let upstream: Upstream
        public init(upstream: Upstream) { self.upstream = upstream }
        public func _run(_ v: @escaping (Output) -> Void, _ d: @escaping (Subscribers.Completion<Failure>) -> Void)
            -> AnyCancellable
        {
            var inner: AnyCancellable?
            var newest = 0
            var isInnerOver = true
            var isOuterOver = false
            let outer = upstream._run(
                {
                    newest += 1
                    let mine = newest
                    inner?.cancel()
                    isInnerOver = false
                    inner = $0._run(v) {
                        guard mine == newest else { return }
                        isInnerOver = true
                        if case .failure = $0 { d($0) } else if isOuterOver { d(.finished) }
                    }
                },
                {
                    isOuterOver = true
                    if case .failure = $0 { d($0) } else if isInnerOver { d(.finished) }
                })
            return AnyCancellable {
                outer.cancel()
                inner?.cancel()
            }
        }
    }
}
extension Result {
    public var publisher: AnyPublisher<Success, Failure> {
        .init { value, done in
            switch self {
            case .success(let result):
                _ = value(result)
                done(.finished)
            case .failure(let error): done(.failure(error))
            }
            return AnyCancellable {}
        }
    }
}
