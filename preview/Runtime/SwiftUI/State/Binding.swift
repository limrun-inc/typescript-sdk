@propertyWrapper @dynamicMemberLookup public struct Binding<Value> {
    let get: () -> Value, set: (Value) -> Void
    var anim: Animation?
    public init(get: @escaping () -> Value, set: @escaping (Value) -> Void) {
        self.get = get
        self.set = set
    }
    public init(get: @escaping () -> Value, set: @escaping (Value, Transaction) -> Void) {
        self.get = get
        self.set = { set($0, Transaction()) }
    }
    public init(projectedValue: Binding<Value>) { self = projectedValue }
    public init<V>(_ b: Binding<V>) where Value == V? {
        self.init(get: { b.wrappedValue }, set: { if let v = $0 { b.wrappedValue = v } })
    }
    public init?(_ b: Binding<Value?>) {
        guard let first = b.wrappedValue else { return nil }
        self.init(get: { b.wrappedValue ?? first }, set: { b.wrappedValue = $0 })
    }
    public var wrappedValue: Value {
        get { get() }
        nonmutating set { if let anim { withAnimation(anim) { set(newValue) } } else { set(newValue) } }
    }
    public var projectedValue: Binding<Value> { self }
    public static func constant(_ v: Value) -> Binding<Value> { Binding(get: { v }, set: { _ in }) }
    public subscript<T>(dynamicMember kp: WritableKeyPath<Value, T>) -> Binding<T> {
        Binding<T>(
            get: { get()[keyPath: kp] },
            set: {
                var v = get()
                v[keyPath: kp] = $0
                wrappedValue = v
            })
    }
    public func animation(_ a: Animation? = .default) -> Binding<Value> {
        var b = self
        b.anim = a
        return b
    }
}

extension Binding: Identifiable where Value: Identifiable { public var id: Value.ID { wrappedValue.id } }

extension Binding: Sequence where Value: MutableCollection {
    public typealias Element = Binding<Value.Element>
    public func makeIterator() -> AnyIterator<Binding<Value.Element>> {
        var i = wrappedValue.startIndex
        return AnyIterator {
            guard i != wrappedValue.endIndex else { return nil }
            defer { i = wrappedValue.index(after: i) }
            let j = i
            return Binding<Value.Element>(get: { wrappedValue[j] }, set: { wrappedValue[j] = $0 })
        }
    }
}

extension Binding: Collection where Value: MutableCollection {
    public var startIndex: Value.Index { wrappedValue.startIndex }
    public var endIndex: Value.Index { wrappedValue.endIndex }
    public func index(after i: Value.Index) -> Value.Index { wrappedValue.index(after: i) }
    public subscript(i: Value.Index) -> Binding<Value.Element> {
        Binding<Value.Element>(get: { wrappedValue[i] }, set: { wrappedValue[i] = $0 })
    }
}
