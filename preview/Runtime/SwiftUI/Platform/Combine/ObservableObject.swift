public final class ObservableObjectPublisher: Publisher, @unchecked Sendable {
    public typealias Output = Void
    public typealias Failure = Never
    let p = PassthroughSubject<Void, Never>()
    public init() {}
    public func send() {
        p.send()
        _invalidate()
    }
    public func _run(_ v: @escaping (Void) -> Void, _ d: @escaping (Subscribers.Completion<Never>) -> Void)
        -> AnyCancellable
    { p._run(v, d) }
}

public protocol ObservableObject: AnyObject {
    associatedtype ObjectWillChangePublisher: Publisher = ObservableObjectPublisher
    where ObjectWillChangePublisher.Failure == Never
    var objectWillChange: ObjectWillChangePublisher { get }
}

final class Entry {
    weak var o: AnyObject?
    let p = ObservableObjectPublisher()
    init(_ o: AnyObject) { self.o = o }
}

nonisolated(unsafe) private var publishers: [ObjectIdentifier: Entry] = [:]

extension ObservableObject where ObjectWillChangePublisher == ObservableObjectPublisher {
    public var objectWillChange: ObservableObjectPublisher {
        let i = ObjectIdentifier(self)
        if let e = publishers[i], e.o === self { return e.p }
        let e = Entry(self)
        publishers[i] = e
        return e.p
    }
}

@propertyWrapper public struct Published<Value> {
    final class Box {
        var v: Value
        let p = PassthroughSubject<Value, Never>()
        var keep: [AnyCancellable] = [], will: (() -> Void)?
        init(_ v: Value) { self.v = v }
        func set(_ n: Value) {
            will?()
            p.send(n)
            v = n
            _invalidate()
        }
    }
    let b: Box
    public init(wrappedValue: Value) { b = Box(wrappedValue) }
    public init(initialValue: Value) { b = Box(initialValue) }
    @available(*, unavailable, message: "@Published is only available on properties of classes") public
        var wrappedValue: Value
    {
        get { fatalError() }
        set { fatalError() }
    }
    public struct Publisher: SwiftUI.Publisher {
        public typealias Output = Value
        public typealias Failure = Never
        let b: Box
        public func _run(_ v: @escaping (Value) -> Void, _ d: @escaping (Subscribers.Completion<Never>) -> Void)
            -> AnyCancellable
        {
            let c = b.p._run(v, d)
            v(b.v)
            return c
        }
    }
    public var projectedValue: Publisher {
        get { .init(b: b) }
        set {}
    }
    public static subscript<O: AnyObject>(_enclosingInstance o: O, wrapped w: ReferenceWritableKeyPath<O, Value>,
        storage s: ReferenceWritableKeyPath<O, Published<Value>>
    ) -> Value {
        get { o[keyPath: s].b.v }
        set {
            let b = o[keyPath: s].b
            if b.will == nil, let x = o as? any ObservableObject {
                func pub<T: ObservableObject>(_ x: T) -> (() -> Void)? {
                    let p = (x.objectWillChange as? ObservableObjectPublisher)
                    return { p?.send() }
                }
                b.will = pub(x)
            }
            b.set(newValue)
        }
    }
}

extension Published: WrapsKept {
    var inside: Any { b.v }
    func takeKept(_ text: String) {
        if let value = KeptValue.value(text, as: Value.self) { b.v = value }
    }
}

/// Listens to the publisher that an object has made itself. The usual one shows changes by itself.
private final class Listening {
    private weak var object: AnyObject?
    private var subscription: AnyCancellable?
    func listen<O: ObservableObject>(to new: O) {
        if O.ObjectWillChangePublisher.self == ObservableObjectPublisher.self || object === new { return }
        object = new
        subscription = new.objectWillChange._run({ _ in _invalidate() }, { _ in })
    }
}
extension ObservableObject {
    @MainActor func listen(_ ctx: _BuildContext, _ slot: Int) {
        ctx.slot(slot + 50_000, Listening()).v.listen(to: self)
    }
}
