@propertyWrapper public struct FocusState<Value: Hashable>: DynamicProperty, GraphConnected {
    @propertyWrapper public struct Binding {
        let h: Ref<Ref<Value>>, empty: Value
        public var wrappedValue: Value {
            get { h.v.v }
            nonmutating set {
                if h.v.v != newValue {
                    h.v.v = newValue
                    _invalidate()
                }
            }
        }
        public var projectedValue: Binding { self }
    }
    let h: Ref<Ref<Value>>, empty: Value
    public init() where Value == Bool {
        h = Ref(Ref(false))
        empty = false
    }
    public init<T: Hashable>() where Value == T? {
        h = Ref(Ref(nil))
        empty = nil
    }
    public var wrappedValue: Value {
        get { h.v.v }
        nonmutating set { projectedValue.wrappedValue = newValue }
    }
    public var projectedValue: Binding { Binding(h: h, empty: empty) }
    func connect(_ ctx: _BuildContext, _ slot: Int) {
        if let r = ctx.node.slots[slot] as? Ref<Value> { h.v = r } else { ctx.node.slots[slot] = h.v }
    }
}
