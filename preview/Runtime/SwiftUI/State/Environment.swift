@propertyWrapper public struct Environment<Value>: DynamicProperty, GraphConnected {
    let r = Ref<EnvironmentValues?>(nil)
    let read: (EnvironmentValues) -> Value
    public init(_ kp: KeyPath<EnvironmentValues, Value>) { read = { $0[keyPath: kp] } }
    public init(_ t: Value.Type) where Value: AnyObject {
        read = { e in
            guard let v = e.objects[ObjectIdentifier(t)] as? Value else {
                fatalError("No Observable object of type \(t) found. Add .environment(_:) to an ancestor view.")
            }
            return v
        }
    }
    public init<T: AnyObject>(_ t: T.Type) where Value == T? { read = { $0.objects[ObjectIdentifier(t)] as? T } }
    public var wrappedValue: Value { read(r.v ?? EnvironmentValues()) }
    func connect(_ ctx: _BuildContext, _ slot: Int) { r.v = ctx.env }
}
