/// State that goes back to its first value when the gesture is over, at once unless a transaction says otherwise.
@propertyWrapper public struct GestureState<Value>: DynamicProperty, GraphConnected {
    let s: State<Value>, initial: Value, whenOver: Transaction
    public init(wrappedValue: Value) { self.init(wrappedValue: wrappedValue, resetTransaction: Transaction()) }
    public init(initialValue: Value) { self.init(wrappedValue: initialValue) }
    public init(wrappedValue: Value, resetTransaction: Transaction) {
        s = State(initialValue: wrappedValue)
        initial = wrappedValue
        whenOver = resetTransaction
    }
    public init(initialValue: Value, resetTransaction: Transaction) {
        self.init(wrappedValue: initialValue, resetTransaction: resetTransaction)
    }
    public init(resetTransaction: Transaction = Transaction()) where Value: ExpressibleByNilLiteral {
        self.init(wrappedValue: nil, resetTransaction: resetTransaction)
    }
    public var wrappedValue: Value { s.wrappedValue }
    public var projectedValue: GestureState<Value> { self }
    func connect(_ ctx: _BuildContext, _ slot: Int) { s.connect(ctx, slot) }
}
