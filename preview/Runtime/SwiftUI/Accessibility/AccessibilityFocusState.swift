/// Where a screen reader is. The page does not say, so this only remembers what the app sets.
@propertyWrapper public struct AccessibilityFocusState<Value: Hashable>: DynamicProperty, GraphConnected {
    public typealias Binding = FocusState<Value>.Binding
    private let state: FocusState<Value>
    public init() where Value == Bool { state = FocusState() }
    public init<T: Hashable>() where Value == T? { state = FocusState() }
    public var wrappedValue: Value {
        get { state.wrappedValue }
        nonmutating set { state.wrappedValue = newValue }
    }
    public var projectedValue: Binding { state.projectedValue }
    func connect(_ ctx: _BuildContext, _ slot: Int) { state.connect(ctx, slot) }
}
