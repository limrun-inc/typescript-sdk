public protocol Subject<Output, Failure>: AnyObject, Publisher {
    func send(_ v: Output)
    func send(completion: Subscribers.Completion<Failure>)
}

extension Subject where Output == Void { public func send() { send(()) } }

public final class PassthroughSubject<Output, Failure: Error>: Subject, @unchecked Sendable {
    var s: [Int: ((Output) -> Void, (Subscribers.Completion<Failure>) -> Void)] = [:], n = 0
    public init() {}
    public func send(_ v: Output) { for k in s.keys.sorted() { s[k]?.0(v) } }
    public func send(completion c: Subscribers.Completion<Failure>) {
        let all = s
        s = [:]
        all.values.forEach { $0.1(c) }
    }
    public func _run(_ v: @escaping (Output) -> Void, _ d: @escaping (Subscribers.Completion<Failure>) -> Void)
        -> AnyCancellable
    {
        n += 1
        let k = n
        s[k] = (v, d)
        return AnyCancellable { [weak self] in self?.s[k] = nil }
    }
}

public final class CurrentValueSubject<Output, Failure: Error>: Subject, @unchecked Sendable {
    let p = PassthroughSubject<Output, Failure>()
    private var v: Output
    public init(_ v: Output) { self.v = v }
    public var value: Output {
        get { v }
        set { send(newValue) }
    }
    public func send(_ x: Output) {
        v = x
        p.send(x)
    }
    public func send(completion c: Subscribers.Completion<Failure>) { p.send(completion: c) }
    public func _run(_ f: @escaping (Output) -> Void, _ d: @escaping (Subscribers.Completion<Failure>) -> Void)
        -> AnyCancellable
    {
        let c = p._run(f, d)
        f(v)
        return c
    }
}
