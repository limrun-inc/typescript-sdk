public protocol FocusedValueKey { associatedtype Value }
/// What the view that has the focus says about itself, mostly for the menus of a Mac or an iPad.
/// The preview has no such menus, so nothing reads these values, and they stay empty.
public struct FocusedValues {
    public subscript<K: FocusedValueKey>(key: K.Type) -> K.Value? {
        get { nil }
        set {}
    }
}
@propertyWrapper public struct FocusedValue<Value>: DynamicProperty {
    public init(_ path: KeyPath<FocusedValues, Value?>) {}
    public var wrappedValue: Value? { nil }
}
@propertyWrapper public struct FocusedBinding<Value>: DynamicProperty {
    public init(_ path: KeyPath<FocusedValues, Binding<Value>?>) {}
    public var wrappedValue: Value? {
        get { nil }
        nonmutating set {}
    }
}
extension View {
    public func focusedValue<V>(_ path: WritableKeyPath<FocusedValues, V?>, _ value: V) -> some View { self }
    public func focusedSceneValue<V>(_ path: WritableKeyPath<FocusedValues, V?>, _ value: V) -> some View { self }
}
