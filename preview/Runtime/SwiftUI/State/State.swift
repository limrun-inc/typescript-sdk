final class StateBox<T>: Keeps {
    nonisolated(unsafe) var v: T
    /// Whether it is no longer what the code says.
    var isChanged = false
    /// What the code made, if it is an object.
    private var object: KeptObject?
    nonisolated init(_ v: T) { self.v = v }
    var kept: String? {
        guard let object else { return isChanged ? KeptValue.text(v) : nil }
        return object.kept(v as AnyObject)
    }
    var lost: String? {
        guard let object else { return isChanged && KeptValue.text(v) == nil ? "\(T.self)" : nil }
        let names = object.lost(v as AnyObject)
        return names.isEmpty ? nil : names.map { "\(T.self).\($0)" }.joined(separator: ", ")
    }

    /// Takes over the value that the last build of the app had in this place.
    @MainActor func takeKept(_ slot: Int, of node: StateNode) {
        if T.self is AnyClass {
            let new = KeptObject(v as AnyObject)
            object = new
            if let text = node.kept?.take(slot, for: node) { new.put(text, in: v as AnyObject) }
            return
        }
        guard let text = node.kept?.take(slot, for: node), let value = KeptValue.value(text, as: T.self) else { return }
        v = value
        isChanged = true
    }
}

extension _BuildContext {
    /// Like `local`, for a place in the app that should outlast an edit.
    func lasting<T>(_ i: Int, _ initial: T) -> Binding<T> {
        let isNew = node.slots[i] == nil
        let box = node.slots[i] as? StateBox<T> ?? StateBox(initial)
        node.slots[i] = box
        if isNew { box.takeKept(i, of: node) }
        return Binding(
            get: { box.v },
            set: {
                box.v = $0
                box.isChanged = true
                _invalidate()
            })
    }
}

@propertyWrapper public struct State<Value>: DynamicProperty, GraphConnected {
    final class Holder {
        /// The one of the view's place, once the view has one.
        var box: StateBox<Value>
        init(_ value: Value) { box = StateBox(value) }
    }
    let h: Holder
    public init(wrappedValue: Value) { h = Holder(wrappedValue) }
    public init(initialValue: Value) { h = Holder(initialValue) }
    public var wrappedValue: Value {
        get { h.box.v }
        nonmutating set {
            let b = h.box
            if sameValue(b.v, newValue) { return }
            b.v = newValue
            b.isChanged = true
            _invalidate()
        }
        nonmutating _modify {
            let b = h.box
            yield &b.v
            b.isChanged = true
            _invalidate()
        }
    }
    public var projectedValue: Binding<Value> {
        let h = h
        return Binding(
            get: { h.box.v },
            set: {
                let b = h.box
                if sameValue(b.v, $0) { return }
                b.v = $0
                b.isChanged = true
                _invalidate()
            })
    }
    func connect(_ ctx: _BuildContext, _ slot: Int) {
        if let b = ctx.node.slots[slot] as? StateBox<Value> {
            h.box = b
        } else {
            ctx.node.slots[slot] = h.box
            h.box.takeKept(slot, of: ctx.node)
        }
    }
}

// In an extension, so that a property without a value stays a parameter of its view's initializer.
extension State where Value: ExpressibleByNilLiteral {
    public init() { self.init(wrappedValue: nil) }
}
